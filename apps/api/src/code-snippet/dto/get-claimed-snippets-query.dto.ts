import { PaginationQueryDto, trimToUpperCase } from '@app/common';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import {
  MENTOR_CLAIMED_SNIPPET_STATUSES,
  type MentorClaimedSnippetStatus,
} from '../code-snippet.constants';

export class GetClaimedSnippetsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimToUpperCase)
  @IsIn(MENTOR_CLAIMED_SNIPPET_STATUSES)
  status?: MentorClaimedSnippetStatus;
}
