import { Language } from '@app/prisma';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateCodeSnippetDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(Language)
  language: Language;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  code: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @Transform(({ obj }: { obj: { tagIds?: unknown } }) => {
    // Preserve the input shape; implicit conversion can turn objects into arrays.
    let value: unknown = obj.tagIds;
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value) as unknown;
      } catch {
        return value;
      }
    }

    return Array.isArray(value)
      ? value.map((id: unknown) =>
          typeof id === 'string' ? id.trim().toLowerCase() : id,
        )
      : value;
  })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds: string[];
}
