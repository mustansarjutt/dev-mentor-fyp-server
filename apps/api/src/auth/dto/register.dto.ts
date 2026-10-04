import { UserRole } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsPassword } from './is-password.decorator';
import { NormalizeEmail } from './normalize-email.transform';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const SELF_REGISTER_ROLES = [
  UserRole.JUNIOR_DEVELOPER,
  UserRole.SENIOR_MENTOR,
] as const;

export class RegisterDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsPassword()
  password: string;

  @IsIn(SELF_REGISTER_ROLES, {
    message: `role must be one of: ${SELF_REGISTER_ROLES.join(', ')}`,
  })
  role: (typeof SELF_REGISTER_ROLES)[number];
}
