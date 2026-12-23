import {
  PaginationQueryDto,
  toBoolean,
  trimToUndefined,
  trimToUpperCase,
} from '@app/common';
import { ArticleStatus } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { MAX_ARTICLE_SEARCH_LENGTH } from '../articles.constants';

export class ListArticlesQueryDto extends PaginationQueryDto {
  limit: number = 20;

  @IsOptional()
  @Transform(trimToUpperCase)
  @IsEnum(ArticleStatus)
  status?: ArticleStatus;

  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MAX_ARTICLE_SEARCH_LENGTH)
  search?: string;

  @IsOptional()
  @IsUUID('4')
  tagId?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  featured?: boolean;
}
