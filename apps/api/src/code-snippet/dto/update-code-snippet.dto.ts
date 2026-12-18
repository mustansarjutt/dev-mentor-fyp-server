import { isProvided } from '@app/common';
import { Language } from '@app/prisma';
import { ValidateIf } from 'class-validator';
import {
  IsSnippetCode,
  IsSnippetDescription,
  IsSnippetLanguage,
  IsSnippetTagIds,
  IsSnippetTitle,
} from './code-snippet.decorators';

export class UpdateCodeSnippetDto {
  @ValidateIf(isProvided)
  @IsSnippetTitle()
  title?: string;

  @ValidateIf(isProvided)
  @IsSnippetLanguage()
  language?: Language;

  @ValidateIf(isProvided)
  @IsSnippetCode()
  code?: string;

  @ValidateIf(isProvided)
  @IsSnippetDescription()
  description?: string;

  @ValidateIf(isProvided)
  @IsSnippetTagIds()
  tagIds?: string[];
}
