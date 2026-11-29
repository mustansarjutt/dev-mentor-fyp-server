import { Language } from '@app/prisma';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class GetMentorSnippetsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Transform(({ obj }: { obj: { language?: unknown } }) => {
    const value = obj.language;
    if (value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed.toUpperCase();
  })
  @IsEnum(Language)
  language?: Language;

  @IsOptional()
  @Transform(({ obj }: { obj: { tagId?: unknown } }) => {
    const value = obj.tagId;
    if (value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed.toLowerCase();
  })
  @IsUUID('4')
  tagId?: string;
}
