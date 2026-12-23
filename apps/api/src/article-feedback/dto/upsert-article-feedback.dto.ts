import { toBoolean, trimToUndefined } from '@app/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_FEEDBACK_COMMENT_LENGTH } from '../article-feedback.constants';

export class UpsertArticleFeedbackDto {
  @Transform(toBoolean)
  @IsBoolean()
  helpful: boolean;

  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MAX_FEEDBACK_COMMENT_LENGTH)
  comment?: string | null;
}
