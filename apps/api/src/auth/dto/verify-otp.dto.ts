import { IsEmail, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

export class VerifyOtpDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @Matches(/^\d{6}$/, { message: 'otp must be a 6 digit code' })
  otp: string;
}
