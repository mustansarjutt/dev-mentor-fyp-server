import { Type } from 'class-transformer';
import { IsOptional } from 'class-validator';
import {
  IsBio,
  IsExpertise,
  IsGithubProfileUrl,
  IsYearsExperience,
} from './mentor-profile.decorators';

export class MentorApplicationDto {
  @IsGithubProfileUrl()
  githubUrl: string;

  @IsOptional()
  @Type(() => Number)
  @IsYearsExperience()
  yearsExperience?: number;

  @IsOptional()
  @IsExpertise()
  expertise?: string[];

  @IsOptional()
  @IsBio()
  bio?: string;
}
