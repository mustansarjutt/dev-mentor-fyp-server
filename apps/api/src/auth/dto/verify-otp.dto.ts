import { IsEmail, Matches } from 'class-validator';
import { NormalizeEmail } from './normalize-email.transform';

export class VerifyOtpDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;

  @Matches(/^\d{6}$/, { message: 'otp must be a 6 digit code' })
  otp: string;
}
