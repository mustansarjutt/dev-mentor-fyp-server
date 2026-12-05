import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import {
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  UserRole,
} from '@app/prisma';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { MentorApplicationDto } from './dto/mentor-application.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { AVATAR_SIZE_PX } from './user.constants';
import { profileSelect } from './user.select';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async getMe(userId: string) {
    return { user: await this.findProfile(userId) };
  }

  async updateProfile(user: AuthUser, dto: UpdateProfileDto) {
    const isMentor = user.role === UserRole.SENIOR_MENTOR;
    const { firstName, lastName, ...mentorFields } = dto;

    const updatesMentorProfile = Object.values(mentorFields).some(
      (value) => value !== undefined,
    );

    if (updatesMentorProfile && !isMentor) {
      throw new ForbiddenException(
        'Only mentors can update mentor profile details',
      );
    }

    const mentorProfileData = updatesMentorProfile
      ? await this.mentorProfileChanges(user.id, mentorFields)
      : undefined;

    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        firstName,
        lastName,
        ...(mentorProfileData
          ? { mentorProfile: { update: mentorProfileData } }
          : {}),
      },
      select: profileSelect,
    });

    return {
      message: 'Profile updated successfully',
      user: updatedUser,
    };
  }

  async submitMentorApplication(user: AuthUser, dto: MentorApplicationDto) {
    if (user.role !== UserRole.SENIOR_MENTOR) {
      throw new ForbiddenException(
        'Only mentors can submit a mentor application',
      );
    }

    try {
      const { user: updatedUser } = await this.prisma.mentorProfile.create({
        data: { ...dto, expertise: dto.expertise ?? [], userId: user.id },
        select: { user: { select: profileSelect } },
      });

      return {
        message: 'Mentor application submitted. It will be reviewed shortly',
        user: updatedUser,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'You have already submitted a mentor application',
        );
      }
      throw error;
    }
  }

  async updateAvatar(user: AuthUser, file: Express.Multer.File) {
    const uploaded = await this.cloudinary.upload(
      file.buffer,
      CloudinaryFolder.USERS,
      {
        resource_type: 'image',
        transformation: [
          {
            width: AVATAR_SIZE_PX,
            height: AVATAR_SIZE_PX,
            crop: 'fill',
            gravity: 'face',
          },
        ],
      },
    );

    const updatedUser = await this.prisma.user
      .update({
        where: { id: user.id },
        data: {
          avatarUrl: uploaded.secure_url,
          avatarPublicId: uploaded.public_id,
        },
        select: profileSelect,
      })
      .catch(async (error: unknown) => {
        await this.deleteImage(uploaded.public_id);
        throw error;
      });

    if (user.avatarPublicId) await this.deleteImage(user.avatarPublicId);

    return {
      message: 'Avatar updated successfully',
      user: updatedUser,
    };
  }

  async removeAvatar(user: AuthUser) {
    if (!user.avatarUrl && !user.avatarPublicId) {
      return {
        message: 'No avatar to remove',
        user: await this.findProfile(user.id),
      };
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: { avatarUrl: null, avatarPublicId: null },
      select: profileSelect,
    });

    if (user.avatarPublicId) await this.deleteImage(user.avatarPublicId);

    return {
      message: 'Avatar removed successfully',
      user: updatedUser,
    };
  }

  private findProfile(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: profileSelect,
    });
  }

  private async mentorProfileChanges(
    userId: string,
    fields: Omit<UpdateProfileDto, 'firstName' | 'lastName'>,
  ): Promise<Prisma.MentorProfileUpdateWithoutUserInput> {
    const current = await this.prisma.mentorProfile.findUnique({
      where: { userId },
      select: { githubUrl: true },
    });
    if (!current) {
      throw new ConflictException('Submit your mentor application first');
    }
    if (
      fields.githubUrl === undefined ||
      fields.githubUrl === current.githubUrl
    ) {
      return fields;
    }

    return {
      ...fields,
      approvalStatus: MentorApprovalStatus.PENDING,
      verifiedAt: null,
      rejectionReason: null,
    };
  }

  private async deleteImage(publicId: string) {
    try {
      if (!(await this.cloudinary.delete(publicId))) {
        this.logger.warn(`Cloudinary image ${publicId} was not deleted`);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to delete Cloudinary image ${publicId}: ${(error as Error).message}`,
      );
    }
  }
}
