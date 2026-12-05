import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { SnippetStatus } from '@app/prisma';

const ALLOWED_STATUSES = [
  SnippetStatus.COMPLETED,
  SnippetStatus.UNDER_REVIEW,
] as const;

type AllowedStatus = (typeof ALLOWED_STATUSES)[number];

export class GetClaimedSnippetsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(ALLOWED_STATUSES)
  status?: AllowedStatus;
}
