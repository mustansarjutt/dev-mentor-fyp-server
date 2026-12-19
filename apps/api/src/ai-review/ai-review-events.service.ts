import { PrismaService, SnippetStatus } from '@app/prisma';
import { RedisService } from '@app/redis';
import {
  Injectable,
  Logger,
  MessageEvent,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  concat,
  defer,
  filter,
  finalize,
  from,
  interval,
  map,
  merge,
  type Observable,
  of,
  ReplaySubject,
  Subject,
  switchMap,
  takeUntil,
  takeWhile,
  timer,
} from 'rxjs';
import {
  AI_REVIEW_EVENTS_CHANNEL,
  AI_REVIEW_SSE_HEARTBEAT_MS,
  AI_REVIEW_SSE_MAX_DURATION_MS,
} from './ai-review.constants';
import type { AiReviewEvent } from './ai-review.types';

const STATUS_EVENT_TYPE = 'status';
const PING_EVENT_TYPE = 'ping';

@Injectable()
export class AiReviewEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiReviewEventsService.name);
  private readonly events$ = new Subject<AiReviewEvent>();
  private subscriber?: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    this.subscriber = this.redis.getClient().duplicate();
    this.subscriber.on('message', (channel: string, message: string) => {
      if (channel !== AI_REVIEW_EVENTS_CHANNEL) {
        return;
      }

      try {
        this.events$.next(JSON.parse(message) as AiReviewEvent);
      } catch {
        this.logger.warn('Ignoring malformed AI review event');
      }
    });

    await this.subscriber.subscribe(AI_REVIEW_EVENTS_CHANNEL);
  }

  async onModuleDestroy() {
    this.events$.complete();
    await this.subscriber?.quit();
  }

  async publish(event: AiReviewEvent): Promise<void> {
    try {
      await this.redis
        .getClient()
        .publish(AI_REVIEW_EVENTS_CHANNEL, JSON.stringify(event));
    } catch (error) {
      this.logger.warn(
        `Failed to publish AI review event for snippet ${event.snippetId}: ${(error as Error).message}`,
      );
    }
  }

  stream(snippetId: string): Observable<AiReviewEvent> {
    return this.events$.pipe(filter((event) => event.snippetId === snippetId));
  }

  async streamForAuthor(
    authorId: string,
    snippetId: string,
  ): Promise<Observable<MessageEvent>> {
    await this.loadSnapshot(authorId, snippetId);

    return defer(() => {
      const buffered = new ReplaySubject<AiReviewEvent>();
      const live = this.stream(snippetId).subscribe(buffered);

      const updates$ = from(this.loadSnapshot(authorId, snippetId)).pipe(
        switchMap((snapshot) => concat(of(snapshot), buffered)),
        map((event): MessageEvent => ({
          type: STATUS_EVENT_TYPE,
          data: event,
        })),
      );

      const heartbeat$ = interval(AI_REVIEW_SSE_HEARTBEAT_MS).pipe(
        map((): MessageEvent => ({ type: PING_EVENT_TYPE, data: {} })),
      );

      return merge(updates$, heartbeat$).pipe(
        takeWhile((message) => !isFinalStatusMessage(message), true),
        takeUntil(timer(AI_REVIEW_SSE_MAX_DURATION_MS)),
        finalize(() => live.unsubscribe()),
      );
    });
  }

  private async loadSnapshot(
    authorId: string,
    snippetId: string,
  ): Promise<AiReviewEvent> {
    const snippet = await this.prisma.codeSnippet.findFirst({
      where: { id: snippetId, authorId },
      select: {
        status: true,
        revision: true,
        aiReview: { select: { status: true } },
      },
    });

    if (!snippet) {
      throw new NotFoundException('Code snippet not found');
    }

    return {
      snippetId,
      revision: snippet.revision,
      aiStatus: snippet.aiReview?.status ?? null,
      snippetStatus: snippet.status,
    };
  }
}

function isFinalStatusMessage(message: MessageEvent) {
  return (
    message.type === STATUS_EVENT_TYPE &&
    (message.data as AiReviewEvent).snippetStatus !== SnippetStatus.PENDING_AI
  );
}
