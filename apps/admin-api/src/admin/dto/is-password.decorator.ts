import { applyDecorators } from '@nestjs/common';
import { IsByteLength, IsStrongPassword } from 'class-validator';

export function IsPassword() {
  return applyDecorators(
    IsStrongPassword(
      {
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 1,
      },
      {
        message:
          'Password must be at least 8 characters and contain an uppercase letter, a lowercase letter, a number and a special character',
      },
    ),
    IsByteLength(0, 72, { message: 'Password must be at most 72 bytes' }),
  );
}
