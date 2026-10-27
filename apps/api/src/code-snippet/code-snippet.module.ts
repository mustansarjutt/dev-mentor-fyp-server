import { Module } from '@nestjs/common';
import { CodeSnippetController } from './code-snippet.controller';
import { CodeSnippetService } from './code-snippet.service';

@Module({
  controllers: [CodeSnippetController],
  providers: [CodeSnippetService],
})
export class CodeSnippetModule {}
