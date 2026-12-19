import { AiModule } from '@app/ai';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ReadonlyModules } from '../readonly-modules/readonly.module';
import { AiReviewEventsService } from './ai-review-events.service';
import { AiReviewQueueService } from './ai-review-queue.service';
import { aiReviewConfig } from './ai-review.config';
import { AI_REVIEW_QUEUE } from './ai-review.constants';
import { AiReviewController } from './ai-review.controller';
import { AiReviewProcessor } from './ai-review.processor';
import { AiReviewService } from './ai-review.service';
import { AiReviewSweeper } from './ai-review.sweeper';

@Module({
  imports: [
    ConfigModule.forFeature(aiReviewConfig),
    BullModule.registerQueue({ name: AI_REVIEW_QUEUE }),
    AiModule,
    ReadonlyModules,
  ],
  controllers: [AiReviewController],
  providers: [
    AiReviewQueueService,
    AiReviewEventsService,
    AiReviewService,
    AiReviewSweeper,
    AiReviewProcessor,
  ],
  exports: [AiReviewQueueService],
})
export class AiReviewModule {}
