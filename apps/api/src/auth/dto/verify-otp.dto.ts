import { trimToLowerCase } from '@app/common';
import { Transform } from 'class-transformer';
import { IsEmail, Matches } from 'class-validator';

export class VerifyOtpDto {
  @Transform(trimToLowerCase)
  @IsEmail()
  email: string;

  @Matches(/^\d{6}$/, { message: 'otp must be a 6 digit code' })
  otp: string;
}
