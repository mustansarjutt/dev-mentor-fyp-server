import { PaginationQueryDto, trimToUpperCase } from '@app/common';
import { Language, SnippetStatus } from '@app/prisma';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';

export class GetMyCodeSnippetsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimToUpperCase)
  @IsEnum(SnippetStatus)
  status?: SnippetStatus;

  @IsOptional()
  @Transform(trimToUpperCase)
  @IsEnum(Language)
  language?: Language;
}
