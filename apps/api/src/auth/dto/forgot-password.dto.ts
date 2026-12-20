import { trimToLowerCase } from '@app/common';
import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';

export class ForgotPasswordDto {
  @Transform(trimToLowerCase)
  @IsEmail()
  email: string;
}
