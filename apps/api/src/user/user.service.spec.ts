import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import { PrismaService, UserRole, UserStatus } from '@app/prisma';
import { Test } from '@nestjs/testing';
import type { AuthUser } from '../auth';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;

  const prisma = {
    user: {
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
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
      expect(result.avatarPublicId).toBe('dev-mentor/users/new');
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
      ).resolves.toMatchObject({ avatarPublicId: 'dev-mentor/users/new' });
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
      expect(result.avatarUrl).toBeNull();
    });

    it('does nothing when the user has no avatar', async () => {
      await expect(service.removeAvatar(user)).resolves.toBe(user);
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
