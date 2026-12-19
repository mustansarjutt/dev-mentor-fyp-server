import { PrismaService, SnippetStatus } from '@app/prisma';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AiReviewQueueService } from './ai-review-queue.service';
import {
  ACTIVE_AI_REVIEW_STATUSES,
  AI_REVIEW_QUEUE,
  AI_REVIEW_STALE_AFTER_MS,
  AI_REVIEW_SWEEP_BATCH_SIZE,
  AI_REVIEW_SWEEP_INTERVAL_MS,
  AI_REVIEW_SWEEP_JOB,
  AI_REVIEW_SWEEP_SCHEDULER_ID,
} from './ai-review.constants';

@Injectable()
export class AiReviewSweeper implements OnApplicationBootstrap {
  private readonly logger = new Logger(AiReviewSweeper.name);

  constructor(
    @InjectQueue(AI_REVIEW_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly queueService: AiReviewQueueService,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.queue.upsertJobScheduler(
        AI_REVIEW_SWEEP_SCHEDULER_ID,
        { every: AI_REVIEW_SWEEP_INTERVAL_MS },
        {
          name: AI_REVIEW_SWEEP_JOB,
          opts: { removeOnComplete: true, removeOnFail: true },
        },
      );
    } catch (error) {
      this.logger.error(
        `Failed to schedule the AI review sweeper: ${(error as Error).message}`,
      );
    }
  }

  async sweep(): Promise<number> {
    const stale = await this.prisma.aiReview.findMany({
      where: {
        status: { in: ACTIVE_AI_REVIEW_STATUSES },
        updatedAt: { lt: new Date(Date.now() - AI_REVIEW_STALE_AFTER_MS) },
        snippet: { status: SnippetStatus.PENDING_AI },
      },
      select: { snippet: { select: { id: true, revision: true } } },
      orderBy: { updatedAt: 'asc' },
      take: AI_REVIEW_SWEEP_BATCH_SIZE,
    });

    for (const { snippet } of stale) {
      await this.queueService.enqueue(snippet.id, snippet.revision);
    }

    if (stale.length) {
      this.logger.log(`Re-enqueued ${stale.length} stale AI review(s)`);
    }

    return stale.length;
  }
}
