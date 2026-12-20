import { toTrimmedArray, trim, trimToUpperCase } from '@app/common';
import { Language } from '@app/prisma';
import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  MAX_SNIPPET_CODE_LENGTH,
  MAX_SNIPPET_DESCRIPTION_LENGTH,
  MAX_SNIPPET_TAGS,
  MAX_SNIPPET_TITLE_LENGTH,
} from '../code-snippet.constants';

export function IsSnippetTitle() {
  return applyDecorators(
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(MAX_SNIPPET_TITLE_LENGTH),
  );
}

export function IsSnippetLanguage() {
  return applyDecorators(Transform(trimToUpperCase), IsEnum(Language));
}

export function IsSnippetCode() {
  return applyDecorators(
    IsString(),
    IsNotEmpty(),
    Matches(/\S/, { message: 'code must not be blank' }),
    MaxLength(MAX_SNIPPET_CODE_LENGTH),
  );
}

export function IsSnippetDescription() {
  return applyDecorators(
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(MAX_SNIPPET_DESCRIPTION_LENGTH),
  );
}

export function IsSnippetTagIds() {
  return applyDecorators(
    Transform(toTrimmedArray),
    IsArray(),
    ArrayMaxSize(MAX_SNIPPET_TAGS),
    ArrayUnique(),
    IsUUID('4', { each: true }),
  );
}
