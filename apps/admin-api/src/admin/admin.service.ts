import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import { Prisma, PrismaService } from '@app/prisma';
import { RedisService } from '@app/redis';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { adminSeedConfig } from './configs/admin-seed.config';
import {
  ADMIN_TOKEN_BLACKLIST_PREFIX,
  AVATAR_SIZE_PX,
  BCRYPT_SALT_ROUNDS,
} from './admin.constants';
import { adminSelect } from './admin.select';
import type { AdminJwtPayload, AuthAdmin } from './admin.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private readonly dummyHash = bcrypt.hashSync(
    'dummy-password',
    BCRYPT_SALT_ROUNDS,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwt: JwtService,
    private readonly cloudinary: CloudinaryService,
    @Inject(adminSeedConfig.KEY)
    private readonly seed: ConfigType<typeof adminSeedConfig>,
  ) {}

  async seedAdmin() {
    const { credentials: seed } = this.seed;
    if (!seed) throw new ForbiddenException('Admin seeding is disabled');

    const existing = await this.prisma.admin.findUnique({
      where: { email: seed.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An admin with this email already exists');
    }

    try {
      const admin = await this.prisma.admin.create({
        data: {
          firstName: seed.firstName,
          lastName: seed.lastName,
          email: seed.email,
          password: await bcrypt.hash(seed.password, BCRYPT_SALT_ROUNDS),
        },
        select: adminSelect,
      });

      return {
        message: 'Admin created successfully',
        admin,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('An admin with this email already exists');
      }

      throw error;
    }
  }

  async loginAdmin({ email, password }: LoginDto) {
    const found = await this.prisma.admin.findUnique({
      where: { email },
      select: { ...adminSelect, password: true },
    });

    if (!found) {
      await bcrypt.compare(password, this.dummyHash);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const { password: passwordHash, ...admin } = found;

    if (!(await bcrypt.compare(password, passwordHash))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const accessToken = await this.jwt.signAsync({
      sub: admin.id,
      email: admin.email,
      jti: randomUUID(),
    });

    return {
      message: 'Logged in successfully',
      accessToken,
      admin,
    };
  }

  async logout({ jti, exp }: AdminJwtPayload) {
    const ttl = exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await this.redis.set(`${ADMIN_TOKEN_BLACKLIST_PREFIX}${jti}`, '1', ttl);
    }

    return {
      message: 'Logged out successfully',
    };
  }

  async changePassword(
    adminId: string,
    { currentPassword, newPassword }: ChangePasswordDto,
  ) {
    const { password: passwordHash } =
      await this.prisma.admin.findUniqueOrThrow({
        where: { id: adminId },
        select: { password: true },
      });

    if (!(await bcrypt.compare(currentPassword, passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    await this.prisma.admin.update({
      where: { id: adminId },
      data: { password: await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS) },
    });

    return {
      message: 'Password has been changed',
    };
  }

  async updateAvatar(admin: AuthAdmin, file: Express.Multer.File) {
    const uploaded = await this.cloudinary.upload(
      file.buffer,
      CloudinaryFolder.ADMINS,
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

    const updatedAdmin = await this.prisma.admin
      .update({
        where: { id: admin.id },
        data: {
          avatarUrl: uploaded.secure_url,
          avatarPublicId: uploaded.public_id,
        },
        select: adminSelect,
      })
      .catch(async (error: unknown) => {
        await this.deleteImage(uploaded.public_id);
        throw error;
      });

    if (admin.avatarPublicId) await this.deleteImage(admin.avatarPublicId);

    return {
      message: 'Avatar updated successfully',
      admin: updatedAdmin,
    };
  }

  async removeAvatar(admin: AuthAdmin) {
    if (!admin.avatarUrl && !admin.avatarPublicId) {
      return {
        message: 'No avatar to remove',
        admin: await this.prisma.admin.findUniqueOrThrow({
          where: { id: admin.id },
          select: adminSelect,
        }),
      };
    }

    const updatedAdmin = await this.prisma.admin.update({
      where: { id: admin.id },
      data: { avatarUrl: null, avatarPublicId: null },
      select: adminSelect,
    });

    if (admin.avatarPublicId) await this.deleteImage(admin.avatarPublicId);

    return {
      message: 'Avatar removed successfully',
      admin: updatedAdmin,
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
