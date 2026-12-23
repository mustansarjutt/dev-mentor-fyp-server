import {
  toBoolean,
  toTrimmedArray,
  trim,
  trimToNull,
  trimToUndefined,
} from '@app/common';
import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  ARTICLE_SLUG_PATTERN,
  MAX_ARTICLE_CONTENT_LENGTH,
  MAX_ARTICLE_EXCERPT_LENGTH,
  MAX_ARTICLE_SLUG_LENGTH,
  MAX_ARTICLE_SOURCE_NAME_LENGTH,
  MAX_ARTICLE_SOURCE_URL_LENGTH,
  MAX_ARTICLE_TAGS,
  MAX_ARTICLE_TITLE_LENGTH,
} from '../articles.constants';

export function IsArticleTitle() {
  return applyDecorators(
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(MAX_ARTICLE_TITLE_LENGTH),
  );
}

export function IsArticleExcerpt() {
  return applyDecorators(
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(MAX_ARTICLE_EXCERPT_LENGTH),
  );
}

export function IsArticleContent() {
  return applyDecorators(
    IsString(),
    IsNotEmpty(),
    Matches(/\S/, { message: 'content must not be blank' }),
    MaxLength(MAX_ARTICLE_CONTENT_LENGTH),
  );
}

export function IsArticleSlug() {
  return applyDecorators(
    Transform(trimToUndefined),
    IsString(),
    MaxLength(MAX_ARTICLE_SLUG_LENGTH),
    Matches(ARTICLE_SLUG_PATTERN, {
      message:
        'slug may only contain lowercase letters and numbers separated by single hyphens',
    }),
  );
}

export function IsArticleTagIds() {
  return applyDecorators(
    Transform(toTrimmedArray),
    IsArray(),
    ArrayMaxSize(MAX_ARTICLE_TAGS),
    ArrayUnique(),
    IsUUID('4', { each: true }),
  );
}

export function IsArticleFeatured() {
  return applyDecorators(Transform(toBoolean), IsBoolean());
}

export function IsArticleSourceName() {
  return applyDecorators(
    Transform(trimToNull),
    IsOptional(),
    IsString(),
    MaxLength(MAX_ARTICLE_SOURCE_NAME_LENGTH),
  );
}

export function IsArticleSourceUrl() {
  return applyDecorators(
    Transform(trimToNull),
    IsOptional(),
    IsString(),
    MaxLength(MAX_ARTICLE_SOURCE_URL_LENGTH),
    IsUrl({ protocols: ['http', 'https'], require_protocol: true }),
  );
}
