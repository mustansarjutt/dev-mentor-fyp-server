import { applyDecorators } from '@nestjs/common';
import { IsStrongPassword, MaxLength } from 'class-validator';

export const PASSWORD_RULES_MESSAGE =
  'Password must be at least 8 characters and contain an uppercase letter, a lowercase letter, a number and a special character';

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
      { message: PASSWORD_RULES_MESSAGE },
    ),
    // bcrypt silently ignores everything after the first 72 bytes.
    MaxLength(72, { message: 'Password must be at most 72 characters' }),
  );
}
