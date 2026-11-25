import { UserRole } from '@app/prisma';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { CurrentUser, Roles } from '../auth';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetUserCodeSnippetsQueryDto } from './dto/get-user-snippets-query.dto';

@Controller('code-snippet')
export class CodeSnippetController {
  constructor(private readonly codeSnippetService: CodeSnippetService) {}

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Post()
  createCodeSnippet(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCodeSnippetDto,
  ) {
    return this.codeSnippetService.createCodeSnippet(userId, dto);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Delete(':id')
  deleteCodeSnippet(
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.deleteCodeSnippet(userId, snippetId);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Get('my-snippets')
  getMyCodeSnippets(
    @CurrentUser('id') userId: string,
    @Query() query: GetUserCodeSnippetsQueryDto,
  ) {
    return this.codeSnippetService.getUserCodeSnippets(userId, query);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  claimCodeSnippet(
    @CurrentUser('id') mentorId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.claimSnippet(mentorId, snippetId);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Post(':id/unclaim')
  @HttpCode(HttpStatus.OK)
  unclaimCodeSnippet(
    @CurrentUser('id') mentorId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.unclaimSnippet(mentorId, snippetId);
  }
}
