import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ArticleFeedbackService } from './article-feedback.service';
import { UpsertArticleFeedbackDto } from './dto/upsert-article-feedback.dto';

@Controller('articles/:articleId/feedback')
export class ArticleFeedbackController {
  constructor(
    private readonly articleFeedbackService: ArticleFeedbackService,
  ) {}

  @Put()
  upsertFeedback(
    @CurrentUser('id') userId: string,
    @Param('articleId', new ParseUUIDPipe({ version: '4' })) articleId: string,
    @Body() dto: UpsertArticleFeedbackDto,
  ) {
    return this.articleFeedbackService.upsertFeedback(userId, articleId, dto);
  }

  @Get('me')
  getMyFeedback(
    @CurrentUser('id') userId: string,
    @Param('articleId', new ParseUUIDPipe({ version: '4' })) articleId: string,
  ) {
    return this.articleFeedbackService.getMyFeedback(userId, articleId);
  }

  @Delete()
  deleteMyFeedback(
    @CurrentUser('id') userId: string,
    @Param('articleId', new ParseUUIDPipe({ version: '4' })) articleId: string,
  ) {
    return this.articleFeedbackService.deleteMyFeedback(userId, articleId);
  }
}
