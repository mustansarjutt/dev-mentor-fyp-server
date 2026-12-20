import { collapseWhitespaceToLowerCase } from '@app/common';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class GetTagsQueryDto {
  @IsOptional()
  @Transform(collapseWhitespaceToLowerCase)
  @IsString()
  @MaxLength(40)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
