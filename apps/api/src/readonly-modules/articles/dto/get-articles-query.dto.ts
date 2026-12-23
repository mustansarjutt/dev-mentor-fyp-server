import { PaginationQueryDto, toBoolean, trimToUndefined } from '@app/common';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { MAX_ARTICLE_SEARCH_LENGTH } from '../articles.constants';

export class GetArticlesQueryDto extends PaginationQueryDto {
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
