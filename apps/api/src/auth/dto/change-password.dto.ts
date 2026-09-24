import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsPassword } from './is-password.decorator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  currentPassword: string;

  @IsPassword()
  newPassword: string;
}
