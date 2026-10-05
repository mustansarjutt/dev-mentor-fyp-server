import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterDto } from './register.dto';
import { ResetPasswordDto } from './reset-password.dto';
import { VerifyOtpDto } from './verify-otp.dto';

function errorsFor<T extends object>(cls: new () => T, plain: object) {
  const errors = validateSync(plainToInstance(cls, plain));
  return Object.fromEntries(
    errors.map((error) => [error.property, error.constraints]),
  );
}

describe('auth DTOs', () => {
  const validRegister = {
    firstName: 'Ali',
    lastName: 'Khan',
    email: '  Ali@Test.com ',
    password: 'Secret#123',
    role: 'JUNIOR_DEVELOPER',
  };

  it('accepts a valid registration and normalizes the email', () => {
    const dto = plainToInstance(RegisterDto, validRegister);

    expect(validateSync(dto)).toHaveLength(0);
    expect(dto.email).toBe('ali@test.com');
  });

  it.each([
    ['shorter than 8 characters', 'Se#12ab'],
    ['missing an uppercase letter', 'secret#123'],
    ['missing a lowercase letter', 'SECRET#123'],
    ['missing a number', 'Secret#abc'],
    ['missing a special character', 'Secret1234'],
  ])('rejects a password %s', (_case, password) => {
    expect(
      errorsFor(RegisterDto, { ...validRegister, password }),
    ).toHaveProperty('password');
    expect(
      errorsFor(ResetPasswordDto, {
        token: 'reset-token',
        newPassword: password,
      }),
    ).toHaveProperty('newPassword');
  });

  it('does not allow self-registering as an admin', () => {
    expect(
      errorsFor(RegisterDto, { ...validRegister, role: 'ADMIN' }),
    ).toHaveProperty('role');
  });

  it('requires the OTP to be exactly 6 digits', () => {
    const email = 'ali@test.com';

    expect(errorsFor(VerifyOtpDto, { email, otp: '12345' })).toHaveProperty(
      'otp',
    );
    expect(errorsFor(VerifyOtpDto, { email, otp: '12345a' })).toHaveProperty(
      'otp',
    );
    expect(errorsFor(VerifyOtpDto, { email, otp: '012345' })).toEqual({});
  });

  it('requires a reset token', () => {
    const newPassword = 'Secret#123';

    expect(errorsFor(ResetPasswordDto, { newPassword })).toHaveProperty(
      'token',
    );
    expect(
      errorsFor(ResetPasswordDto, { token: '', newPassword }),
    ).toHaveProperty('token');
    expect(
      errorsFor(ResetPasswordDto, { token: 'reset-token', newPassword }),
    ).toEqual({});
  });
});
