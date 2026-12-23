import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ArticleFeedbackService } from './article-feedback.service';
import { ListArticleFeedbackQueryDto } from './dto/list-article-feedback-query.dto';

@Controller('article/:id/feedback')
export class ArticleFeedbackController {
  constructor(
    private readonly articleFeedbackService: ArticleFeedbackService,
  ) {}

  @Get()
  getFeedback(
    @Param('id', new ParseUUIDPipe({ version: '4' })) articleId: string,
    @Query() query: ListArticleFeedbackQueryDto,
  ) {
    return this.articleFeedbackService.getFeedback(articleId, query);
  }

  @Delete(':feedbackId')
  deleteFeedback(
    @Param('id', new ParseUUIDPipe({ version: '4' })) articleId: string,
    @Param('feedbackId', new ParseUUIDPipe({ version: '4' }))
    feedbackId: string,
  ) {
    return this.articleFeedbackService.deleteFeedback(articleId, feedbackId);
  }
}
