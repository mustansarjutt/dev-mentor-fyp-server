import { IsPassword } from './is-password.decorator';
import { VerifyOtpDto } from './verify-otp.dto';

export class ResetPasswordDto extends VerifyOtpDto {
  @IsPassword()
  newPassword: string;
}
