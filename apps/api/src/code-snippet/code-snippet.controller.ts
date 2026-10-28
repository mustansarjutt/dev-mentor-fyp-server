import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { CurrentUser } from '../auth';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetUserCodeSnippetsQueryDto } from './dto/get-user-snippets-query.dto';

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

  @Delete(':id')
  deleteCodeSnippet(
    @CurrentUser('id') userId: string,
    @Param('id') snippetId: string,
  ) {
    return this.codeSnippetService.deleteCodeSnippet(userId, snippetId);
  }

  @Get('my-snippets')
  getMyCodeSnippets(
    @CurrentUser('id') userId: string,
    @Query() query: GetUserCodeSnippetsQueryDto,
  ) {
    return this.codeSnippetService.getUserCodeSnippets(userId, query);
  }
}
