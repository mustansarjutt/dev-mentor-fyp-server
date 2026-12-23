import { ArticleStatus } from '@app/prisma';

export const MAX_ARTICLE_TITLE_LENGTH = 200;
export const MAX_ARTICLE_EXCERPT_LENGTH = 300;
export const MAX_ARTICLE_CONTENT_LENGTH = 50_000;
export const MAX_ARTICLE_SLUG_LENGTH = 100;
export const MAX_ARTICLE_SOURCE_NAME_LENGTH = 100;
export const MAX_ARTICLE_SOURCE_URL_LENGTH = 2048;
export const MAX_ARTICLE_TAGS = 5;
export const MAX_ARTICLE_SEARCH_LENGTH = 100;

export const ARTICLE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ARTICLE_SLUG_BASE_MAX_LENGTH = 90;
export const ARTICLE_SLUG_FALLBACK = 'article';
export const ARTICLE_SLUG_MAX_ATTEMPTS = 3;

export const ARTICLE_WORDS_PER_MINUTE = 200;

export const ARTICLE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const ARTICLE_IMAGE_FILE_TYPES = /^image\/(jpeg|png|webp|gif)$/;
export const ARTICLE_IMAGE_MAX_WIDTH_PX = 1600;

export const PUBLISHABLE_ARTICLE_STATUSES: ArticleStatus[] = [
  ArticleStatus.DRAFT,
  ArticleStatus.ARCHIVED,
];

export const DELETABLE_ARTICLE_STATUSES: ArticleStatus[] = [
  ArticleStatus.DRAFT,
  ArticleStatus.ARCHIVED,
];

export const ARTICLE_NOT_FOUND_MESSAGE = 'Article not found';
