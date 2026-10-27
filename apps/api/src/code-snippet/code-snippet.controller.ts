import { Body, Controller, Post } from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { CurrentUser } from '../auth';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';

@Controller('code-snippet')
export class CodeSnippetController {
  constructor(private readonly codeSnippetService: CodeSnippetService) {}

  @Post()
  createCodeSnippet(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCodeSnippetDto,
  ) {
    return this.codeSnippetService.createCodeSnippet(userId, dto);
  }
}
