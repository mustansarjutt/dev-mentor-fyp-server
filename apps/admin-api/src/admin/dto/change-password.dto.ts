import { IsPassword } from '@app/common';
import { IsByteLength, IsNotEmpty, IsString } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @IsByteLength(0, 72)
  currentPassword: string;

  @IsPassword()
  newPassword: string;
}
