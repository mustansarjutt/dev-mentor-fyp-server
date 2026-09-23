import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterDto } from './register.dto';
import { ResetPasswordDto } from './reset-password.dto';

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
        email: 'ali@test.com',
        otp: '123456',
        newPassword: password,
      }),
    ).toHaveProperty('newPassword');
  });

  it('does not allow self-registering as an admin', () => {
    expect(
      errorsFor(RegisterDto, { ...validRegister, role: 'ADMIN' }),
    ).toHaveProperty('role');
  });

  it('requires a GitHub profile URL for mentors', () => {
    const mentor = { ...validRegister, role: 'SENIOR_MENTOR' };

    expect(errorsFor(RegisterDto, mentor)).toHaveProperty('githubUrl');
    expect(
      errorsFor(RegisterDto, {
        ...mentor,
        githubUrl: 'https://gitlab.com/ali',
      }),
    ).toHaveProperty('githubUrl');
    expect(
      errorsFor(RegisterDto, {
        ...mentor,
        githubUrl: 'https://github.com/ali',
      }),
    ).toEqual({});
  });

  it('requires the OTP to be exactly 6 digits', () => {
    const base = { email: 'ali@test.com', newPassword: 'Secret#123' };

    expect(
      errorsFor(ResetPasswordDto, { ...base, otp: '12345' }),
    ).toHaveProperty('otp');
    expect(
      errorsFor(ResetPasswordDto, { ...base, otp: '12345a' }),
    ).toHaveProperty('otp');
    expect(errorsFor(ResetPasswordDto, { ...base, otp: '012345' })).toEqual({});
  });
});
