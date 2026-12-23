import { CloudinaryModule } from '@app/cloudinary';
import { Module } from '@nestjs/common';
import { ArticleFeedbackController } from './article-feedback.controller';
import { ArticleFeedbackService } from './article-feedback.service';
import { ArticlesController } from './articles.controller';
import { ArticlesService } from './articles.service';

@Module({
  imports: [CloudinaryModule],
  controllers: [ArticlesController, ArticleFeedbackController],
  providers: [ArticlesService, ArticleFeedbackService],
})
export class ArticlesModule {}
