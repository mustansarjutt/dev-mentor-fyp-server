import { IsNotEmpty, IsString } from 'class-validator';
import { IsPassword } from './is-password.decorator';

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  token: string;

  @IsPassword()
  newPassword: string;
}
