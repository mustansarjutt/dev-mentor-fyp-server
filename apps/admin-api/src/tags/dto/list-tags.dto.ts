import { PaginationQueryDto, trimToUndefined } from '@app/common';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_TAG_NAME_LENGTH } from './tag.decorators';

export class ListTagsDto extends PaginationQueryDto {
  limit: number = 20;

  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MAX_TAG_NAME_LENGTH)
  search?: string;
}
