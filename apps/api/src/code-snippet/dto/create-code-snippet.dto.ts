import { Language } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateCodeSnippetDto {
  @Transform(({ value }) => value?.trim())
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @Transform(({ value }) => value?.trim()?.toUpperCase())
  @IsEnum(Language)
  language: Language;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  code: string;

  @Transform(({ value }) => value?.trim())
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @ValidateIf((o) => o.tags !== undefined && o.tags !== null && o.tags !== '')
  @Transform(({ value }) => {
    if (Array.isArray(value))
      return value.map((v) => (typeof v === 'string' ? v.trim() : v));
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed)
          ? parsed.map((v) => (typeof v === 'string' ? v.trim() : v))
          : value;
      } catch {
        return value;
      }
    }

    return value;
  })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];
}
