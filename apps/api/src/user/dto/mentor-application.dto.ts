import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsExpertise } from './mentor-profile.decorators';
import { Transform, Type } from 'class-transformer';

export class MentorApplicationDto {
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @Matches(/^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/?$/, {
    message: 'githubUrl must be a GitHub profile URL',
  })
  githubUrl: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  yearsExperience?: number;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);

        if (Array.isArray(parsed)) {
          return parsed.map((v) => (typeof v === 'string' ? v.trim() : v));
        }

        return parsed;
      } catch {
        return value;
      }
    }

    if (Array.isArray(value)) {
      return value.map((v) => (typeof v === 'string' ? v.trim() : v));
    }

    return value;
  })
  @IsArray()
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  @IsExpertise()
  expertise?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  bio?: string;
}
