import { PaginationQueryDto, toBoolean } from '@app/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class ListArticleFeedbackQueryDto extends PaginationQueryDto {
  limit: number = 20;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  helpful?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  hasComment?: boolean;
}
