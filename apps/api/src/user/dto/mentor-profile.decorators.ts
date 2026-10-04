import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const isProvided = (_dto: object, value: unknown) => value !== undefined;

export function IsGithubProfileUrl() {
  return applyDecorators(
    IsUrl({ protocols: ['https'], require_protocol: true }),
    Matches(/^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/?$/, {
      message: 'githubUrl must be a GitHub profile URL',
    }),
  );
}

export function IsYearsExperience() {
  return applyDecorators(IsInt(), Min(0), Max(60));
}

export function IsExpertise() {
  return applyDecorators(
    IsArray(),
    ArrayMaxSize(20),
    IsString({ each: true }),
    MaxLength(50, { each: true }),
  );
}

export function IsBio() {
  return applyDecorators(Transform(trim), IsString(), MaxLength(1000));
}
