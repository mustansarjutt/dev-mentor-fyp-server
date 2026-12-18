import { Module } from '@nestjs/common';
import { CodeSnippetController } from './code-snippet.controller';
import { CodeSnippetService } from './code-snippet.service';
import { SnippetReviewService } from './snippet-review.service';

@Module({
  controllers: [CodeSnippetController],
  providers: [CodeSnippetService, SnippetReviewService],
})
export class CodeSnippetModule {}
