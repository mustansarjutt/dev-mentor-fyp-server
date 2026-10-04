import { MailerService } from '@app/mailer';
import { Prisma, PrismaService, UserRole, UserStatus } from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { OtpPurpose } from './auth.constants';
import { authUserSelect } from './auth.select';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto';
import { OtpService } from './otp.service';

describe('AuthService', () => {
  let service: AuthService;

  const prisma = {
    user: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn<Promise<unknown>, [object]>(),
      update: jest.fn<
        Promise<unknown>,
        [{ where: { id: string }; data: { password: string } }]
      >(),
    },
  };
  const otp = {
    issue: jest.fn<
      Promise<string | null>,
      [OtpPurpose, string, { passwordHash: string }]
    >(),
    verify: jest.fn(),
    revoke: jest.fn(),
  };
  const mailer = {
    sendOtpEmail: jest.fn(),
    sendPasswordResetOtpEmail: jest.fn(),
    sendWelcomeEmail: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };

  const registerDto: RegisterDto = {
    firstName: 'Ali',
    lastName: 'Khan',
    email: 'ali@test.com',
    password: 'Secret#123',
    role: UserRole.JUNIOR_DEVELOPER,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mailer.sendWelcomeEmail.mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: OtpService, useValue: otp },
        { provide: MailerService, useValue: mailer },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('registerUser', () => {
    it('caches the details with a hashed password and emails the OTP', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      otp.issue.mockResolvedValue('123456');

      await service.registerUser(registerDto);

      const [purpose, email, pending] = otp.issue.mock.calls[0];
      expect(purpose).toBe(OtpPurpose.Register);
      expect(email).toBe('ali@test.com');
      expect(pending).not.toHaveProperty('password');
      await expect(
        bcrypt.compare('Secret#123', pending.passwordHash),
      ).resolves.toBe(true);
      expect(mailer.sendOtpEmail).toHaveBeenCalledWith('ali@test.com', {
        otp: '123456',
        expiresInMinutes: 10,
        name: 'Ali',
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects an email that is already registered', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1' });

      await expect(service.registerUser(registerDto)).rejects.toThrow(
        ConflictException,
      );
      expect(otp.issue).not.toHaveBeenCalled();
    });

    it('returns 429 while the resend cooldown is active', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      otp.issue.mockResolvedValue(null);

      await expect(service.registerUser(registerDto)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
      expect(mailer.sendOtpEmail).not.toHaveBeenCalled();
    });

    it('revokes the OTP when the email cannot be sent', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      otp.issue.mockResolvedValue('123456');
      mailer.sendOtpEmail.mockRejectedValue(new Error('SMTP down'));

      await expect(service.registerUser(registerDto)).rejects.toThrow(
        'SMTP down',
      );
      expect(otp.revoke).toHaveBeenCalledWith(
        OtpPurpose.Register,
        'ali@test.com',
      );
    });
  });

  describe('verifyOtp', () => {
    const pending = {
      firstName: 'Sara',
      lastName: 'Ahmed',
      email: 'sara@test.com',
      passwordHash: 'hash',
    };

    it('creates the user after the OTP is verified and logs them in', async () => {
      otp.verify.mockResolvedValue({
        ...pending,
        role: UserRole.JUNIOR_DEVELOPER,
      });
      prisma.user.create.mockResolvedValue({
        id: 'u1',
        email: 'sara@test.com',
        firstName: 'Sara',
        role: UserRole.JUNIOR_DEVELOPER,
      });
      jwt.signAsync.mockResolvedValue('token');

      const result = await service.verifyOtp({
        email: 'sara@test.com',
        otp: '123456',
      });

      expect(otp.verify).toHaveBeenCalledWith(
        OtpPurpose.Register,
        'sara@test.com',
        '123456',
      );
      expect(prisma.user.create.mock.calls[0][0]).toMatchObject({
        data: {
          email: 'sara@test.com',
          password: 'hash',
          role: UserRole.JUNIOR_DEVELOPER,
        },
        select: authUserSelect,
      });
      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 'u1',
        email: 'sara@test.com',
        role: UserRole.JUNIOR_DEVELOPER,
      });
      expect(result.accessToken).toBe('token');
      expect(result.user).toEqual({
        id: 'u1',
        email: 'sara@test.com',
        firstName: 'Sara',
        role: UserRole.JUNIOR_DEVELOPER,
      });
      expect(mailer.sendWelcomeEmail).toHaveBeenCalled();
    });

    it('creates a mentor without a mentor profile', async () => {
      otp.verify.mockResolvedValue({
        ...pending,
        role: UserRole.SENIOR_MENTOR,
      });
      prisma.user.create.mockResolvedValue({ id: 'u1', ...pending });

      await service.verifyOtp({ email: 'sara@test.com', otp: '123456' });

      const { data } = prisma.user.create.mock.calls[0][0] as {
        data: object;
      };
      expect(data).toMatchObject({ role: UserRole.SENIOR_MENTOR });
      expect(data).not.toHaveProperty('mentorProfile');
    });

    it('does not create a user when the OTP is invalid', async () => {
      otp.verify.mockRejectedValue(new BadRequestException());

      await expect(
        service.verifyOtp({ email: 'sara@test.com', otp: '000000' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('maps a unique email violation to a conflict', async () => {
      otp.verify.mockResolvedValue({
        ...pending,
        role: UserRole.JUNIOR_DEVELOPER,
      });
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.verifyOtp({ email: 'sara@test.com', otp: '123456' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('loginUser', () => {
    const user = {
      id: 'u1',
      email: 'ali@test.com',
      role: UserRole.JUNIOR_DEVELOPER,
      status: UserStatus.ACTIVE,
      password: bcrypt.hashSync('Secret#123', 4),
    };

    it('returns an access token and the user without password or status', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      jwt.signAsync.mockResolvedValue('token');

      const result = await service.loginUser({
        email: 'ali@test.com',
        password: 'Secret#123',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'ali@test.com' },
        select: { ...authUserSelect, password: true, status: true },
      });
      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 'u1',
        email: 'ali@test.com',
        role: UserRole.JUNIOR_DEVELOPER,
      });
      expect(result.message).toBe('Logged in successfully');
      expect(result.accessToken).toBe('token');
      expect(result.user).not.toHaveProperty('password');
      expect(result.user).not.toHaveProperty('status');
    });

    it('rejects a wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.loginUser({ email: 'ali@test.com', password: 'Wrong#123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects an unknown email with the same error', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.loginUser({ email: 'nobody@test.com', password: 'Secret#123' }),
      ).rejects.toThrow('Invalid email or password');
    });

    it('rejects a suspended account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        status: UserStatus.SUSPENDED,
      });

      await expect(
        service.loginUser({ email: 'ali@test.com', password: 'Secret#123' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('forgotPassword', () => {
    it('emails a reset OTP to an existing user', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', firstName: 'Ali' });
      otp.issue.mockResolvedValue('654321');

      await service.forgotPassword({ email: 'ali@test.com' });

      expect(otp.issue).toHaveBeenCalledWith(
        OtpPurpose.ResetPassword,
        'ali@test.com',
        { userId: 'u1' },
      );
      expect(mailer.sendPasswordResetOtpEmail).toHaveBeenCalledWith(
        'ali@test.com',
        { otp: '654321', expiresInMinutes: 10, name: 'Ali' },
      );
    });

    it('gives the same response for an unknown email without sending', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        firstName: 'A',
      });
      otp.issue.mockResolvedValue('654321');
      const known = await service.forgotPassword({ email: 'ali@test.com' });

      jest.clearAllMocks();
      prisma.user.findUnique.mockResolvedValueOnce(null);
      const unknown = await service.forgotPassword({ email: 'x@test.com' });

      expect(unknown).toEqual(known);
      expect(otp.issue).not.toHaveBeenCalled();
      expect(mailer.sendPasswordResetOtpEmail).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('stores a bcrypt hash of the new password after verifying the OTP', async () => {
      otp.verify.mockResolvedValue({ userId: 'u1' });

      await service.resetPassword({
        email: 'ali@test.com',
        otp: '654321',
        newPassword: 'NewSecret#1',
      });

      expect(otp.verify).toHaveBeenCalledWith(
        OtpPurpose.ResetPassword,
        'ali@test.com',
        '654321',
      );
      const { where, data } = prisma.user.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'u1' });
      await expect(bcrypt.compare('NewSecret#1', data.password)).resolves.toBe(
        true,
      );
    });

    it('does not change the password when the OTP is invalid', async () => {
      otp.verify.mockRejectedValue(new BadRequestException());

      await expect(
        service.resetPassword({
          email: 'ali@test.com',
          otp: '000000',
          newPassword: 'NewSecret#1',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    beforeEach(() => {
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        password: bcrypt.hashSync('Secret#123', 4),
      });
    });

    it('stores a bcrypt hash of the new password', async () => {
      await service.changePassword('u1', {
        currentPassword: 'Secret#123',
        newPassword: 'NewSecret#1',
      });

      const { where, data } = prisma.user.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'u1' });
      await expect(bcrypt.compare('NewSecret#1', data.password)).resolves.toBe(
        true,
      );
    });

    it('rejects a wrong current password', async () => {
      await expect(
        service.changePassword('u1', {
          currentPassword: 'Wrong#123',
          newPassword: 'NewSecret#1',
        }),
      ).rejects.toThrow('Current password is incorrect');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a new password equal to the current one', async () => {
      await expect(
        service.changePassword('u1', {
          currentPassword: 'Secret#123',
          newPassword: 'Secret#123',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });
});
