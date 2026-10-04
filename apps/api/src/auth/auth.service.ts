import { MailerService } from '@app/mailer';
import { Prisma, PrismaService, UserRole, UserStatus } from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import {
  BCRYPT_SALT_ROUNDS,
  OTP_TTL_SECONDS,
  OtpPurpose,
} from './auth.constants';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto';
import { profileSelect } from '../user/user.select';
import type { JwtPayload } from './auth.types';
import { OtpService } from './otp.service';

type PendingRegistration = Omit<RegisterDto, 'password'> & {
  passwordHash: string;
};

interface PasswordResetPayload {
  userId: string;
}

const OTP_TTL_MINUTES = OTP_TTL_SECONDS / 60;

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

const FORGOT_PASSWORD_MESSAGE =
  'If an account exists for this email, a password reset OTP has been sent';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  private readonly dummyHash = bcrypt.hashSync(
    'dummy-password',
    BCRYPT_SALT_ROUNDS,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly mailer: MailerService,
    private readonly jwt: JwtService,
  ) {}

  async registerUser(dto: RegisterDto) {
    await this.assertEmailAvailable(dto.email);

    const { password, ...details } = dto;
    const pending: PendingRegistration = {
      ...details,
      passwordHash: await bcrypt.hash(password, BCRYPT_SALT_ROUNDS),
    };

    const code = await this.otp.issue(OtpPurpose.Register, dto.email, pending);
    if (!code) {
      throw new HttpException(
        'An OTP was sent recently. Please wait a minute before trying again',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      await this.mailer.sendOtpEmail(dto.email, {
        otp: code,
        expiresInMinutes: OTP_TTL_MINUTES,
        name: dto.firstName,
      });
    } catch (error) {
      await this.otp.revoke(OtpPurpose.Register, dto.email);
      throw error;
    }

    return {
      message: `An OTP has been sent to ${dto.email}. It expires in ${OTP_TTL_MINUTES} minutes`,
    };
  }

  async verifyOtp({ email, otp }: VerifyOtpDto) {
    const pending = await this.otp.verify<PendingRegistration>(
      OtpPurpose.Register,
      email,
      otp,
    );

    const user = await this.createUser(pending);

    this.mailer
      .sendWelcomeEmail(user.email, { name: user.firstName })
      .catch((error: Error) =>
        this.logger.warn(
          `Welcome email to ${user.email} failed: ${error.message}`,
        ),
      );

    return { message: 'Email verified. Your account has been created', user };
  }

  async loginUser({ email, password }: LoginDto) {
    const found = await this.prisma.user.findUnique({
      where: { email },
      select: { ...profileSelect, password: true, status: true },
    });

    if (!found) {
      await bcrypt.compare(password, this.dummyHash);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const { password: passwordHash, status, ...user } = found;
    if (!(await bcrypt.compare(password, passwordHash))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    if (status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Your account has been suspended');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const accessToken = await this.jwt.signAsync(payload);

    return { message: 'Logged in successfully', accessToken, user };
  }

  async forgotPassword({ email }: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, firstName: true },
    });

    if (!user) return { message: FORGOT_PASSWORD_MESSAGE };

    const payload: PasswordResetPayload = { userId: user.id };
    const code = await this.otp.issue(OtpPurpose.ResetPassword, email, payload);
    if (!code) return { message: FORGOT_PASSWORD_MESSAGE };

    try {
      await this.mailer.sendPasswordResetOtpEmail(email, {
        otp: code,
        expiresInMinutes: OTP_TTL_MINUTES,
        name: user.firstName,
      });
    } catch (error) {
      await this.otp.revoke(OtpPurpose.ResetPassword, email);
      throw error;
    }

    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  async resetPassword({ email, otp, newPassword }: ResetPasswordDto) {
    const { userId } = await this.otp.verify<PasswordResetPayload>(
      OtpPurpose.ResetPassword,
      email,
      otp,
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS) },
    });

    return { message: 'Password has been reset. You can now log in' };
  }

  async changePassword(
    userId: string,
    { currentPassword, newPassword }: ChangePasswordDto,
  ) {
    const { password: passwordHash } = await this.prisma.user.findUniqueOrThrow(
      { where: { id: userId }, select: { password: true } },
    );

    if (!(await bcrypt.compare(currentPassword, passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS) },
    });

    return { message: 'Password has been changed' };
  }

  private async assertEmailAvailable(email: string) {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }
  }

  private async createUser(pending: PendingRegistration) {
    const isMentor = pending.role === UserRole.SENIOR_MENTOR;

    try {
      return await this.prisma.user.create({
        data: {
          firstName: pending.firstName,
          lastName: pending.lastName,
          email: pending.email,
          password: pending.passwordHash,
          role: pending.role,
          mentorProfile:
            isMentor && pending.githubUrl
              ? {
                  create: {
                    githubUrl: pending.githubUrl,
                    yearsExperience: pending.yearsExperience,
                    expertise: pending.expertise ?? [],
                    bio: pending.bio,
                  },
                }
              : undefined,
        },
        select: profileSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }
}
