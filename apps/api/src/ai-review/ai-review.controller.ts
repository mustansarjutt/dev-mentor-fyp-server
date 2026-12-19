import { UserRole } from '@app/prisma';
import {
  Controller,
  MessageEvent,
  Param,
  ParseUUIDPipe,
  Sse,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AiReviewEventsService } from './ai-review-events.service';

@Controller('code-snippet')
export class AiReviewController {
  constructor(private readonly aiReviewEvents: AiReviewEventsService) {}

  @Roles(UserRole.JUNIOR_DEVELOPER)
  @Sse(':id/ai-review/events')
  streamAiReviewEvents(
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) snippetId: string,
  ): Promise<Observable<MessageEvent>> {
    return this.aiReviewEvents.streamForAuthor(userId, snippetId);
  }
}
