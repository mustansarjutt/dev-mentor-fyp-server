import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import {
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  UserRole,
  UserStatus,
} from '@app/prisma';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AuthUser } from '../auth';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;

  const prisma = {
    user: {
      findUniqueOrThrow: jest.fn<
        Promise<unknown>,
        [{ where: { id: string }; select: Record<string, unknown> }]
      >(),
      update: jest.fn<
        Promise<unknown>,
        [{ where: { id: string }; data: Record<string, unknown> }]
      >(),
    },
    mentorProfile: {
      findUnique: jest.fn(),
      create: jest.fn<Promise<unknown>, [{ data: Record<string, unknown> }]>(),
    },
  };
  const cloudinary = {
    upload: jest.fn(),
    delete: jest.fn(),
  };

  const user: AuthUser = {
    id: 'u1',
    firstName: 'Ali',
    lastName: 'Khan',
    email: 'ali@test.com',
    role: UserRole.JUNIOR_DEVELOPER,
    status: UserStatus.ACTIVE,
    avatarUrl: null,
    avatarPublicId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const withAvatar: AuthUser = {
    ...user,
    avatarUrl: 'https://res.cloudinary.com/old.jpg',
    avatarPublicId: 'dev-mentor/users/old',
  };
  const file = { buffer: Buffer.from('image') } as Express.Multer.File;

  beforeEach(async () => {
    jest.clearAllMocks();
    cloudinary.upload.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/new.jpg',
      public_id: 'dev-mentor/users/new',
    });
    cloudinary.delete.mockResolvedValue(true);
    prisma.user.update.mockImplementation(({ data }: { data: object }) =>
      Promise.resolve({ ...user, ...data }),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = moduleRef.get(UserService);
  });

  describe('getMe', () => {
    it('selects only public fields, including the mentor approval state', async () => {
      prisma.user.findUniqueOrThrow.mockResolvedValue({ id: 'u1' });

      await expect(service.getMe('u1')).resolves.toEqual({
        user: { id: 'u1' },
      });

      const { where, select } = prisma.user.findUniqueOrThrow.mock.calls[0][0];
      expect(where).toEqual({ id: 'u1' });
      expect(select).not.toHaveProperty('password');
      expect(select).not.toHaveProperty('avatarPublicId');
      expect(select).not.toHaveProperty('status');
      expect(select.mentorProfile).toEqual({
        select: expect.objectContaining({
          approvalStatus: true,
          rejectionReason: true,
        }) as unknown,
      });
    });
  });

  describe('updateProfile', () => {
    const mentor: AuthUser = { ...user, role: UserRole.SENIOR_MENTOR };

    it('updates the name of any user', async () => {
      await service.updateProfile(user, { firstName: 'Ahmed' });

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: {
            firstName: 'Ahmed',
            lastName: undefined,
            mentorProfile: undefined,
          },
        }),
      );
    });

    it('does not let a junior developer set mentor fields', async () => {
      await expect(
        service.updateProfile(user, { bio: 'Hello' }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('asks a mentor without a profile to apply first', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.updateProfile(mentor, { bio: 'Hello' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('lets a mentor without a profile update their name', async () => {
      await service.updateProfile(mentor, { firstName: 'Sara' });

      expect(prisma.mentorProfile.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalled();
    });

    it('updates the mentor profile without touching approval', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/sara',
      });

      await service.updateProfile(mentor, {
        bio: 'NestJS mentor',
        expertise: ['NestJS'],
        yearsExperience: null,
      });

      expect(prisma.user.update.mock.calls[0][0].data.mentorProfile).toEqual({
        update: {
          bio: 'NestJS mentor',
          expertise: ['NestJS'],
          yearsExperience: null,
        },
      });
    });

    it('sends the mentor back for approval when the GitHub URL changes', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/old',
      });

      await service.updateProfile(mentor, {
        githubUrl: 'https://github.com/new',
      });

      expect(prisma.user.update.mock.calls[0][0].data.mentorProfile).toEqual({
        update: {
          githubUrl: 'https://github.com/new',
          approvalStatus: MentorApprovalStatus.PENDING,
          verifiedAt: null,
          rejectionReason: null,
        },
      });
    });

    it('keeps the approval when the same GitHub URL is sent again', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/same',
      });

      await service.updateProfile(mentor, {
        githubUrl: 'https://github.com/same',
      });

      expect(prisma.user.update.mock.calls[0][0].data.mentorProfile).toEqual({
        update: { githubUrl: 'https://github.com/same' },
      });
    });
  });

  describe('submitMentorApplication', () => {
    const mentor: AuthUser = { ...user, role: UserRole.SENIOR_MENTOR };
    const application = { githubUrl: 'https://github.com/sara' };

    it('creates a mentor profile and returns the updated user', async () => {
      prisma.mentorProfile.create.mockResolvedValue({ user: { id: 'u1' } });

      await expect(
        service.submitMentorApplication(mentor, application),
      ).resolves.toEqual({
        message: 'Mentor application submitted. It will be reviewed shortly',
        user: { id: 'u1' },
      });
      expect(prisma.mentorProfile.create.mock.calls[0][0].data).toEqual({
        githubUrl: 'https://github.com/sara',
        expertise: [],
        userId: 'u1',
      });
    });

    it('does not let a junior developer apply', async () => {
      await expect(
        service.submitMentorApplication(user, application),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.mentorProfile.create).not.toHaveBeenCalled();
    });

    it('rejects a second application', async () => {
      prisma.mentorProfile.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.submitMentorApplication(mentor, application),
      ).rejects.toThrow('You have already submitted a mentor application');
    });
  });

  describe('updateAvatar', () => {
    it('uploads the image and stores its url and public id', async () => {
      const result = await service.updateAvatar(user, file);

      expect(cloudinary.upload).toHaveBeenCalledWith(
        file.buffer,
        CloudinaryFolder.USERS,
        expect.objectContaining({ resource_type: 'image' }),
      );
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: {
            avatarUrl: 'https://res.cloudinary.com/new.jpg',
            avatarPublicId: 'dev-mentor/users/new',
          },
        }),
      );
      expect(result.message).toBe('Avatar updated successfully');
      expect(result.user.avatarUrl).toBe('https://res.cloudinary.com/new.jpg');
      expect(cloudinary.delete).not.toHaveBeenCalled();
    });

    it('deletes the previous image after saving the new one', async () => {
      await service.updateAvatar(withAvatar, file);

      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/users/old');
      expect(prisma.user.update.mock.invocationCallOrder[0]).toBeLessThan(
        cloudinary.delete.mock.invocationCallOrder[0],
      );
    });

    it('keeps the previous image when the upload fails', async () => {
      cloudinary.upload.mockRejectedValue(new Error('Cloudinary down'));

      await expect(service.updateAvatar(withAvatar, file)).rejects.toThrow(
        'Cloudinary down',
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(cloudinary.delete).not.toHaveBeenCalled();
    });

    it('deletes the new upload and keeps the old one when the db update fails', async () => {
      prisma.user.update.mockRejectedValue(new Error('DB down'));

      await expect(service.updateAvatar(withAvatar, file)).rejects.toThrow(
        'DB down',
      );
      expect(cloudinary.delete).toHaveBeenCalledTimes(1);
      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/users/new');
    });

    it('still succeeds when the old image cannot be deleted', async () => {
      cloudinary.delete.mockRejectedValue(new Error('Cloudinary down'));

      await expect(
        service.updateAvatar(withAvatar, file),
      ).resolves.toMatchObject({
        user: { avatarUrl: 'https://res.cloudinary.com/new.jpg' },
      });
    });
  });

  describe('removeAvatar', () => {
    it('clears the avatar fields and deletes the image', async () => {
      const result = await service.removeAvatar(withAvatar);

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: { avatarUrl: null, avatarPublicId: null },
        }),
      );
      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/users/old');
      expect(result.message).toBe('Avatar removed successfully');
      expect(result.user.avatarUrl).toBeNull();
    });

    it('returns the profile without writing when the user has no avatar', async () => {
      prisma.user.findUniqueOrThrow.mockResolvedValue({ id: 'u1' });

      await expect(service.removeAvatar(user)).resolves.toEqual({
        message: 'No avatar to remove',
        user: { id: 'u1' },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(cloudinary.delete).not.toHaveBeenCalled();
    });

    it('clears an avatar url that has no public id without calling Cloudinary', async () => {
      await service.removeAvatar({
        ...user,
        avatarUrl: 'https://example.com/a.png',
      });

      expect(prisma.user.update).toHaveBeenCalled();
      expect(cloudinary.delete).not.toHaveBeenCalled();
    });
  });
});
