import { IsByteLength, IsNotEmpty, IsString } from 'class-validator';
import { IsPassword } from './is-password.decorator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @IsByteLength(0, 72)
  currentPassword: string;

  @IsPassword()
  newPassword: string;
}
