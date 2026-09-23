import { IsEmail } from 'class-validator';
import { NormalizeEmail } from './normalize-email.transform';

export class ForgotPasswordDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;
}
