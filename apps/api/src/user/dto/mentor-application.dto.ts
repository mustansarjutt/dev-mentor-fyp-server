import { IsOptional, ValidateIf } from 'class-validator';
import {
  IsBio,
  IsExpertise,
  IsGithubProfileUrl,
  IsYearsExperience,
  isProvided,
} from './mentor-profile.decorators';

export class MentorApplicationDto {
  @IsGithubProfileUrl()
  githubUrl: string;

  @IsOptional()
  @IsYearsExperience()
  yearsExperience?: number;

  @ValidateIf(isProvided)
  @IsExpertise()
  expertise?: string[];

  @IsOptional()
  @IsBio()
  bio?: string;
}
