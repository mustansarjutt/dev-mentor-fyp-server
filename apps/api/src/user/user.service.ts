import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import { PrismaService } from '@app/prisma';
import { Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth';
import { AVATAR_SIZE_PX } from './user.constants';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  getMe(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      omit: { password: true },
      include: { mentorProfile: true },
    });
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

    let updated: AuthUser;
    try {
      updated = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          avatarUrl: uploaded.secure_url,
          avatarPublicId: uploaded.public_id,
        },
        omit: { password: true },
      });
    } catch (error) {
      await this.deleteImage(uploaded.public_id);
      throw error;
    }

    if (user.avatarPublicId) await this.deleteImage(user.avatarPublicId);

    return updated;
  }

  async removeAvatar(user: AuthUser) {
    if (!user.avatarUrl && !user.avatarPublicId) return user;

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { avatarUrl: null, avatarPublicId: null },
      omit: { password: true },
    });

    if (user.avatarPublicId) await this.deleteImage(user.avatarPublicId);

    return updated;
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
