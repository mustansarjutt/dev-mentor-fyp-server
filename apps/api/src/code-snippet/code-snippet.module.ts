import { Module } from '@nestjs/common';
import { AiReviewModule } from '../ai-review/ai-review.module';
import { CodeSnippetController } from './code-snippet.controller';
import { CodeSnippetService } from './code-snippet.service';
import { SnippetReviewService } from './snippet-review.service';

@Module({
  imports: [AiReviewModule],
  controllers: [CodeSnippetController],
  providers: [CodeSnippetService, SnippetReviewService],
})
export class CodeSnippetModule {}
