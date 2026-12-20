import { IsPassword } from '@app/common';
import { IsNotEmpty, IsString } from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  token: string;

  @IsPassword()
  newPassword: string;
}
