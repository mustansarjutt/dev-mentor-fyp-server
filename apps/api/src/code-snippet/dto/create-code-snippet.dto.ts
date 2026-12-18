import { toBoolean } from '@app/common';
import { Language } from '@app/prisma';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import {
  IsSnippetCode,
  IsSnippetDescription,
  IsSnippetLanguage,
  IsSnippetTagIds,
  IsSnippetTitle,
} from './code-snippet.decorators';

export class CreateCodeSnippetDto {
  @IsSnippetTitle()
  title: string;

  @IsSnippetLanguage()
  language: Language;

  @IsSnippetCode()
  code: string;

  @IsSnippetDescription()
  description: string;

  @IsSnippetTagIds()
  tagIds: string[];

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  saveAsDraft?: boolean;
}
