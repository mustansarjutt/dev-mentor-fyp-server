import { paginationArgs, paginationMeta } from '@app/common';
import {
  CommentSeverity,
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  SnippetStatus,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  CLAIM_EXPIRY_HOURS,
  MAX_ACTIVE_MENTOR_CLAIMS,
  MENTOR_CLAIMABLE_STATUS,
  MENTOR_CLAIMED_SNIPPET_STATUSES,
} from './code-snippet.constants';
import {
  claimedSnippetInclude,
  claimedSnippetListInclude,
  mentorSnippetInclude,
  snippetDetailInclude,
  snippetReviewInclude,
} from './code-snippet.select';
import {
  countCodeLines,
  findSnippetStateOrThrow,
  formatSnippet,
  type SnippetWithTags,
} from './code-snippet.utils';
import { GetClaimedSnippetsQueryDto } from './dto/get-claimed-snippets-query.dto';
import { GetMentorSnippetsQueryDto } from './dto/get-mentor-snippets-query.dto';
import {
  ReviewInlineCommentDto,
  SubmitSnippetReviewDto,
} from './dto/submit-snippet-review.dto';

const MENTOR_ACTION_MESSAGES = {
  claim: { before: 'claiming snippets', cannot: 'claim snippets' },
  review: { before: 'submitting reviews', cannot: 'submit reviews' },
  queue: {
    before: 'viewing the review queue',
    cannot: 'view the review queue',
  },
  viewQueued: {
    before: 'viewing queued snippets',
    cannot: 'view queued snippets',
  },
} as const;

type MentorAction = keyof typeof MENTOR_ACTION_MESSAGES;

type MentorProfileClient = Pick<
  Prisma.TransactionClient,
  'mentorProfile' | '$queryRaw'
>;

type InlineCommentRange = Pick<ReviewInlineCommentDto, 'startLine' | 'endLine'>;

const CLAIM_EXPIRY_MS = CLAIM_EXPIRY_HOURS * 60 * 60 * 1000;

@Injectable()
export class SnippetReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getMentorQueueSnippets(
    mentorId: string,
    query: GetMentorSnippetsQueryDto,
  ) {
    await this.assertApprovedMentor(this.prisma, mentorId, 'queue');

    const { language, tagId } = query;

    const where: Prisma.CodeSnippetWhereInput = {
      ...this.mentorQueueWhere(mentorId),
      ...(language ? { language } : {}),
      ...(tagId ? { tags: { some: { tagId } } } : {}),
    };

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        include: mentorSnippetInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => formatSnippet(snippet)),
      meta: paginationMeta(count, query),
    };
  }

  async claimCodeSnippet(mentorId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      await this.assertApprovedMentor(tx, mentorId, 'claim', { lock: true });

      const activeClaims = await tx.codeSnippet.count({
        where: this.activeClaimWhere(mentorId),
      });

      if (activeClaims >= MAX_ACTIVE_MENTOR_CLAIMS) {
        throw new ConflictException(
          `You can only have up to ${MAX_ACTIVE_MENTOR_CLAIMS} active code snippets under review at a time`,
        );
      }

      const { count } = await tx.codeSnippet.updateMany({
        where: {
          id: snippetId,
          ...this.mentorQueueWhere(mentorId),
        },
        data: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
          claimedAt: new Date(),
        },
      });

      if (count === 0) {
        const existing = await findSnippetStateOrThrow(tx, snippetId);

        if (existing.authorId === mentorId) {
          throw new ForbiddenException(
            'You cannot claim your own code snippet',
          );
        }

        if (existing.status === SnippetStatus.UNDER_REVIEW) {
          throw new ConflictException(
            existing.assignedMentorId === mentorId
              ? 'You have already claimed this code snippet'
              : 'Code snippet is already claimed by another mentor',
          );
        }

        if (existing.status === SnippetStatus.PENDING_AI) {
          throw new ConflictException(
            'Code snippet is still awaiting AI review and cannot be claimed yet',
          );
        }

        if (existing.status === SnippetStatus.REJECTED) {
          throw new ConflictException(
            'Code snippet was rejected by the AI review and cannot be claimed',
          );
        }

        throw new ConflictException(
          'Code snippet is not available for mentor review',
        );
      }

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
    });

    return {
      message: 'Code snippet claimed successfully',
      data: this.formatClaimedSnippet(snippet),
    };
  }

  async unclaimCodeSnippet(mentorId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.codeSnippet.updateMany({
        where: {
          id: snippetId,
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
        data: {
          assignedMentorId: null,
          status: MENTOR_CLAIMABLE_STATUS,
          claimedAt: null,
        },
      });

      if (count === 0) {
        const existing = await findSnippetStateOrThrow(tx, snippetId);

        this.assertNotAssignedToAnotherMentor(
          existing.assignedMentorId,
          mentorId,
          'You can only unclaim a code snippet assigned to you',
        );

        if (existing.status === SnippetStatus.COMPLETED) {
          throw new ConflictException(
            'Cannot unclaim a completed code snippet',
          );
        }

        throw new ConflictException(
          'Code snippet is not currently under review',
        );
      }

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
    });

    return {
      message: 'Code snippet unclaimed successfully',
      data: formatSnippet(snippet),
    };
  }

  async submitCodeSnippetReview(
    mentorId: string,
    snippetId: string,
    dto: SubmitSnippetReviewDto,
  ) {
    const inlineComments = dto.inlineComments ?? [];

    this.assertValidInlineCommentRanges(inlineComments);

    try {
      const review = await this.prisma.$transaction(async (tx) => {
        await this.assertApprovedMentor(tx, mentorId, 'review');

        const { count } = await tx.codeSnippet.updateMany({
          where: {
            id: snippetId,
            assignedMentorId: mentorId,
            status: SnippetStatus.UNDER_REVIEW,
          },
          data: {
            status: SnippetStatus.COMPLETED,
            completedAt: new Date(),
          },
        });

        if (count === 0) {
          const existing = await findSnippetStateOrThrow(tx, snippetId);

          this.assertNotAssignedToAnotherMentor(
            existing.assignedMentorId,
            mentorId,
            'You can only submit a review for a code snippet assigned to you',
          );

          if (existing.status === SnippetStatus.COMPLETED) {
            throw new ConflictException(
              'A review has already been submitted for this code snippet',
            );
          }

          throw new ConflictException(
            'Code snippet must be claimed and under review before submitting a review',
          );
        }

        if (inlineComments.length > 0) {
          const { code } = await tx.codeSnippet.findUniqueOrThrow({
            where: { id: snippetId },
            select: { code: true },
          });
          this.assertInlineCommentsWithinCode(code, inlineComments);
        }

        return tx.snippetReview.create({
          data: {
            snippetId,
            mentorId,
            verdict: dto.verdict,
            summary: dto.summary,
            strengths: dto.strengths ?? null,
            improvements: dto.improvements ?? null,
            refactoredCode: dto.refactoredCode ?? null,
            inlineComments: {
              create: inlineComments.map((comment) => ({
                startLine: comment.startLine,
                endLine: comment.endLine,
                severity: comment.severity ?? CommentSeverity.SUGGESTION,
                body: comment.body,
                suggestedCode: comment.suggestedCode ?? null,
              })),
            },
          },
          include: snippetReviewInclude,
        });
      });

      return {
        message: 'Code snippet review submitted successfully',
        data: review,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A review has already been submitted for this code snippet',
        );
      }
      throw error;
    }
  }

  async getClaimedCodeSnippets(
    mentorId: string,
    query: GetClaimedSnippetsQueryDto,
  ) {
    const where: Prisma.CodeSnippetWhereInput = {
      assignedMentorId: mentorId,
      status: query.status ?? { in: [...MENTOR_CLAIMED_SNIPPET_STATUSES] },
    };

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ claimedAt: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
        include: claimedSnippetListInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => this.formatClaimedSnippet(snippet)),
      meta: paginationMeta(count, query),
    };
  }

  async getClaimStats(mentorId: string) {
    const [activeClaims, completedReviews] = await Promise.all([
      this.prisma.codeSnippet.count({
        where: this.activeClaimWhere(mentorId),
      }),
      this.prisma.snippetReview.count({ where: { mentorId } }),
    ]);

    return {
      data: {
        activeClaims,
        maxActiveClaims: MAX_ACTIVE_MENTOR_CLAIMS,
        remainingClaims: Math.max(0, MAX_ACTIVE_MENTOR_CLAIMS - activeClaims),
        completedReviews,
      },
    };
  }

  async findMentorViewableSnippet(mentorId: string, snippetId: string) {
    const assigned = await this.prisma.codeSnippet.findFirst({
      where: { id: snippetId, assignedMentorId: mentorId },
      include: snippetDetailInclude,
    });

    if (assigned) {
      return assigned;
    }

    await this.assertApprovedMentor(this.prisma, mentorId, 'viewQueued');

    return this.prisma.codeSnippet.findFirst({
      where: { id: snippetId, ...this.mentorQueueWhere(mentorId) },
      include: snippetDetailInclude,
    });
  }

  private claimExpiryCutoff() {
    return new Date(Date.now() - CLAIM_EXPIRY_MS);
  }

  private mentorQueueWhere(mentorId: string) {
    return {
      authorId: { not: mentorId },
      OR: [
        {
          status: { in: [MENTOR_CLAIMABLE_STATUS, SnippetStatus.UNDER_REVIEW] },
          assignedMentorId: null,
        },
        {
          status: SnippetStatus.UNDER_REVIEW,
          claimedAt: { lt: this.claimExpiryCutoff() },
        },
      ],
    } satisfies Prisma.CodeSnippetWhereInput;
  }

  private activeClaimWhere(mentorId: string) {
    return {
      assignedMentorId: mentorId,
      status: SnippetStatus.UNDER_REVIEW,
      claimedAt: { gte: this.claimExpiryCutoff() },
    } satisfies Prisma.CodeSnippetWhereInput;
  }

  private formatClaimedSnippet<
    T extends SnippetWithTags & {
      status: SnippetStatus;
      claimedAt: Date | null;
    },
  >(snippet: T) {
    const claimExpiresAt =
      snippet.status === SnippetStatus.UNDER_REVIEW && snippet.claimedAt
        ? new Date(snippet.claimedAt.getTime() + CLAIM_EXPIRY_MS)
        : null;

    return { ...formatSnippet(snippet), claimExpiresAt };
  }

  private assertNotAssignedToAnotherMentor(
    assignedMentorId: string | null,
    mentorId: string,
    message: string,
  ) {
    if (assignedMentorId !== null && assignedMentorId !== mentorId) {
      throw new ForbiddenException(message);
    }
  }

  private async assertApprovedMentor(
    client: MentorProfileClient,
    mentorId: string,
    action: MentorAction,
    { lock = false }: { lock?: boolean } = {},
  ) {
    const messages = MENTOR_ACTION_MESSAGES[action];

    const profile = lock
      ? (
          await client.$queryRaw<{ approvalStatus: MentorApprovalStatus }[]>`
            SELECT "approvalStatus" FROM "MentorProfile"
            WHERE "userId" = ${mentorId}
            FOR UPDATE
          `
        )[0]
      : await client.mentorProfile.findUnique({
          where: { userId: mentorId },
          select: { approvalStatus: true },
        });

    if (!profile) {
      throw new ForbiddenException(
        `Submit your mentor application before ${messages.before}`,
      );
    }

    if (profile.approvalStatus === MentorApprovalStatus.REJECTED) {
      throw new ForbiddenException(
        `Your mentor application was rejected and you cannot ${messages.cannot}`,
      );
    }

    if (profile.approvalStatus !== MentorApprovalStatus.APPROVED) {
      throw new ForbiddenException(
        `Your mentor application must be approved before ${messages.before}`,
      );
    }
  }

  private assertValidInlineCommentRanges(inlineComments: InlineCommentRange[]) {
    for (const { startLine, endLine } of inlineComments) {
      if (endLine < startLine) {
        throw new BadRequestException(
          `Invalid inline comment line range (${startLine}-${endLine}): endLine must be >= startLine`,
        );
      }
    }
  }

  private assertInlineCommentsWithinCode(
    code: string,
    inlineComments: InlineCommentRange[],
  ) {
    const totalLines = countCodeLines(code);

    for (const { startLine, endLine } of inlineComments) {
      if (endLine > totalLines) {
        throw new BadRequestException(
          `Inline comment line range (${startLine}-${endLine}) exceeds code snippet line count (${totalLines})`,
        );
      }
    }
  }
}
