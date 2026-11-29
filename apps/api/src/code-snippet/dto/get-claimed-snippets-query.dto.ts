import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MENTOR_CLAIMED_SNIPPET_STATUSES,
  type MentorClaimedSnippetStatus,
} from '../code-snippet.constants';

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
  @Transform(({ obj }: { obj: { status?: unknown } }) => {
    const value = obj.status;
    if (value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed.toUpperCase();
  })
  @IsIn(MENTOR_CLAIMED_SNIPPET_STATUSES)
  status?: MentorClaimedSnippetStatus;
}
