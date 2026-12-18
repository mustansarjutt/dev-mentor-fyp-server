import { PaginationQueryDto, trimToUpperCase } from '@app/common';
import { Language } from '@app/prisma';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

export class GetMentorSnippetsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimToUpperCase)
  @IsEnum(Language)
  language?: Language;

  @IsOptional()
  @IsUUID('4')
  tagId?: string;
}
