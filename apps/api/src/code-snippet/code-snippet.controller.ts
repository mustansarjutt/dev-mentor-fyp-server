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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthUser } from '../auth/auth.types';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetClaimedSnippetsQueryDto } from './dto/get-claimed-snippets-query.dto';
import { GetMentorSnippetsQueryDto } from './dto/get-mentor-snippets-query.dto';
import { GetUserCodeSnippetsQueryDto } from './dto/get-user-snippets-query.dto';
import { SubmitSnippetReviewDto } from './dto/submit-snippet-review.dto';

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
  @Get('queue')
  getMentorQueueSnippets(
    @CurrentUser('id') mentorId: string,
    @Query() query: GetMentorSnippetsQueryDto,
  ) {
    return this.codeSnippetService.getMentorSnippets(mentorId, query);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Get('claimed')
  getClaimedCodeSnippets(
    @CurrentUser('id') mentorId: string,
    @Query() query: GetClaimedSnippetsQueryDto,
  ) {
    return this.codeSnippetService.getClaimedSnippets(mentorId, query);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER, UserRole.SENIOR_MENTOR)
  @Get(':id')
  getCodeSnippetById(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.getCodeSnippetById(user, snippetId);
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

  @Roles(UserRole.SENIOR_MENTOR)
  @Post(':id/review')
  submitCodeSnippetReview(
    @CurrentUser('id') mentorId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
    @Body() dto: SubmitSnippetReviewDto,
  ) {
    return this.codeSnippetService.submitSnippetReview(
      mentorId,
      snippetId,
      dto,
    );
  }
}
