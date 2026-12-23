import { isProvided } from '@app/common';
import { ValidateIf } from 'class-validator';
import {
  IsArticleContent,
  IsArticleExcerpt,
  IsArticleFeatured,
  IsArticleSlug,
  IsArticleSourceName,
  IsArticleSourceUrl,
  IsArticleTagIds,
  IsArticleTitle,
} from './article.decorators';

export class UpdateArticleDto {
  @ValidateIf(isProvided)
  @IsArticleTitle()
  title?: string;

  @ValidateIf(isProvided)
  @IsArticleExcerpt()
  excerpt?: string;

  @ValidateIf(isProvided)
  @IsArticleContent()
  content?: string;

  @ValidateIf(isProvided)
  @IsArticleSlug()
  slug?: string;

  @ValidateIf(isProvided)
  @IsArticleTagIds()
  tagIds?: string[];

  @IsArticleSourceName()
  sourceName?: string | null;

  @IsArticleSourceUrl()
  sourceUrl?: string | null;

  @ValidateIf(isProvided)
  @IsArticleFeatured()
  isFeatured?: boolean;
}
