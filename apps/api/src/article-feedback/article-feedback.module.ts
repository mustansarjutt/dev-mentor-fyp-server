import { Module } from '@nestjs/common';
import { ArticleFeedbackController } from './article-feedback.controller';
import { ArticleFeedbackService } from './article-feedback.service';

@Module({
  controllers: [ArticleFeedbackController],
  providers: [ArticleFeedbackService],
})
export class ArticleFeedbackModule {}
