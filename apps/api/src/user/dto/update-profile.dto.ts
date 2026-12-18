import { isProvided, trim } from '@app/common';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  IsBio,
  IsExpertise,
  IsGithubProfileUrl,
  IsYearsExperience,
} from './mentor-profile.decorators';

export class UpdateProfileDto {
  @ValidateIf(isProvided)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName?: string;

  @ValidateIf(isProvided)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName?: string;

  @ValidateIf(isProvided)
  @IsGithubProfileUrl()
  githubUrl?: string;

  @IsOptional()
  @IsYearsExperience()
  yearsExperience?: number | null;

  @ValidateIf(isProvided)
  @IsExpertise()
  expertise?: string[];

  @IsOptional()
  @IsBio()
  bio?: string | null;
}
