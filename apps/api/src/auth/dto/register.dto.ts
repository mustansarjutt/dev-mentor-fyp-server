import { UserRole } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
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

  @ValidateIf((dto: RegisterDto) => dto.role === UserRole.SENIOR_MENTOR)
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @Matches(/^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/?$/, {
    message: 'githubUrl must be a GitHub profile URL',
  })
  githubUrl?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  yearsExperience?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  expertise?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  bio?: string;
}
