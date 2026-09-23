import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NormalizeEmail } from './normalize-email.transform';

export class LoginDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;

  // Only presence is checked here; strength rules apply when a password is set.
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password: string;
}
