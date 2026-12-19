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
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { SnippetReviewService } from './snippet-review.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthUser } from '../auth/auth.types';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetClaimedSnippetsQueryDto } from './dto/get-claimed-snippets-query.dto';
import { GetMentorSnippetsQueryDto } from './dto/get-mentor-snippets-query.dto';
import { GetMyCodeSnippetsQueryDto } from './dto/get-my-code-snippets-query.dto';
import { SubmitSnippetReviewDto } from './dto/submit-snippet-review.dto';
import { UpdateCodeSnippetDto } from './dto/update-code-snippet.dto';

@Controller('code-snippet')
export class CodeSnippetController {
  constructor(
    private readonly codeSnippetService: CodeSnippetService,
    private readonly snippetReviewService: SnippetReviewService,
  ) {}

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Post()
  createCodeSnippet(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCodeSnippetDto,
  ) {
    return this.codeSnippetService.createCodeSnippet(userId, dto);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Patch(':id')
  updateCodeSnippet(
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
    @Body() dto: UpdateCodeSnippetDto,
  ) {
    return this.codeSnippetService.updateCodeSnippet(userId, snippetId, dto);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  submitCodeSnippet(
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.submitCodeSnippet(userId, snippetId);
  }

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Post(':id/ai-review/retry')
  @HttpCode(HttpStatus.OK)
  retryAiReview(
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.codeSnippetService.retryAiReview(userId, snippetId);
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
    @Query() query: GetMyCodeSnippetsQueryDto,
  ) {
    return this.codeSnippetService.getMyCodeSnippets(userId, query);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Get('queue')
  getMentorQueueSnippets(
    @CurrentUser('id') mentorId: string,
    @Query() query: GetMentorSnippetsQueryDto,
  ) {
    return this.snippetReviewService.getMentorQueueSnippets(mentorId, query);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Get('claimed')
  getClaimedCodeSnippets(
    @CurrentUser('id') mentorId: string,
    @Query() query: GetClaimedSnippetsQueryDto,
  ) {
    return this.snippetReviewService.getClaimedCodeSnippets(mentorId, query);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Get('claimed/stats')
  getClaimStats(@CurrentUser('id') mentorId: string) {
    return this.snippetReviewService.getClaimStats(mentorId);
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
    return this.snippetReviewService.claimCodeSnippet(mentorId, snippetId);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Post(':id/unclaim')
  @HttpCode(HttpStatus.OK)
  unclaimCodeSnippet(
    @CurrentUser('id') mentorId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ) {
    return this.snippetReviewService.unclaimCodeSnippet(mentorId, snippetId);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Post(':id/review')
  submitCodeSnippetReview(
    @CurrentUser('id') mentorId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
    @Body() dto: SubmitSnippetReviewDto,
  ) {
    return this.snippetReviewService.submitCodeSnippetReview(
      mentorId,
      snippetId,
      dto,
    );
  }
}
