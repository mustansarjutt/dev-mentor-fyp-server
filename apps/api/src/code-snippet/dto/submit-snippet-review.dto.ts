import {
  blankToUndefined,
  trim,
  trimToUndefined,
  trimToUpperCase,
} from '@app/common';
import { CommentSeverity, ReviewVerdict } from '@app/prisma';
import { Transform, Type } from 'class-transformer';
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  startLine: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  endLine: number;

  @IsOptional()
  @Transform(trimToUpperCase)
  @IsEnum(CommentSeverity)
  severity?: CommentSeverity;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_INLINE_COMMENT_BODY_LENGTH)
  body: string;

  @IsOptional()
  @Transform(blankToUndefined)
  @IsString()
  @MaxLength(MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH)
  suggestedCode?: string;
}

export class SubmitSnippetReviewDto {
  @Transform(trimToUpperCase)
  @IsEnum(ReviewVerdict)
  verdict: ReviewVerdict;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REVIEW_SUMMARY_LENGTH)
  summary: string;

  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MAX_REVIEW_SECTION_LENGTH)
  strengths?: string;

  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MAX_REVIEW_SECTION_LENGTH)
  improvements?: string;

  @IsOptional()
  @Transform(blankToUndefined)
  @IsString()
  @MaxLength(MAX_REVIEW_REFACTORED_CODE_LENGTH)
  refactoredCode?: string;

  @IsOptional()
  @Type(() => ReviewInlineCommentDto)
  @IsArray()
  @ArrayMaxSize(MAX_REVIEW_INLINE_COMMENTS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  inlineComments?: ReviewInlineCommentDto[];
}
