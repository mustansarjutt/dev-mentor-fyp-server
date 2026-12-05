import { CommentSeverity, ReviewVerdict } from '@app/prisma';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MAX_INLINE_COMMENT_BODY_LENGTH,
  MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH,
  MAX_REVIEW_INLINE_COMMENTS,
  MAX_REVIEW_REFACTORED_CODE_LENGTH,
  MAX_REVIEW_SECTION_LENGTH,
  MAX_REVIEW_SUMMARY_LENGTH,
} from '../code-snippet.constants';

export class ReviewInlineCommentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  startLine: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  endLine: number;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(CommentSeverity)
  severity?: CommentSeverity;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_INLINE_COMMENT_BODY_LENGTH)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH)
  suggestedCode?: string;
}

export class SubmitSnippetReviewDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(ReviewVerdict)
  verdict: ReviewVerdict;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REVIEW_SUMMARY_LENGTH)
  summary: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MAX_REVIEW_SECTION_LENGTH)
  strengths?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MAX_REVIEW_SECTION_LENGTH)
  improvements?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_REVIEW_REFACTORED_CODE_LENGTH)
  refactoredCode?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || !Array.isArray(value)) {
      return value;
    }

    return value.map((item: unknown) =>
      typeof item === 'object' && item !== null && !Array.isArray(item)
        ? plainToInstance(ReviewInlineCommentDto, item, {
            enableImplicitConversion: true,
          })
        : item,
    );
  })
  @IsArray()
  @ArrayMaxSize(MAX_REVIEW_INLINE_COMMENTS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  inlineComments?: ReviewInlineCommentDto[];
}
