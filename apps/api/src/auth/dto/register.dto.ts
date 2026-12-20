import {
  IsPassword,
  trim,
  trimToLowerCase,
  trimToUpperCase,
} from '@app/common';
import { UserRole } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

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

  @Transform(trimToLowerCase)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsPassword()
  password: string;

  @Transform(trimToUpperCase)
  @IsEnum(UserRole)
  role: UserRole;
}
