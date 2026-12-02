import {
  CommentSeverity,
  Language,
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  ReviewVerdict,
  SnippetStatus,
  TagSource,
  UserRole,
  UserStatus,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth';
import {
  MAX_ACTIVE_MENTOR_CLAIMS,
  MENTOR_CLAIMED_SNIPPET_STATUSES,
} from './code-snippet.constants';
import {
  claimedSnippetInclude,
  claimedSnippetListInclude,
  mentorSnippetInclude,
  snippetDetailInclude,
  snippetReviewInclude,
  userSnippetListInclude,
} from './code-snippet.select';
import { CodeSnippetService } from './code-snippet.service';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { SubmitSnippetReviewDto } from './dto/submit-snippet-review.dto';

describe('CodeSnippetService', () => {
  const tagIds = [
    'c1f04ee2-d720-48b5-9cc2-b7584fcad401',
    'c1f04ee2-d720-48b5-9cc2-b7584fcad402',
  ];
  const prisma = {
    $transaction: jest.fn(),
    tag: {
      findMany: jest.fn<Promise<{ id: string }[]>, [Prisma.TagFindManyArgs]>(),
    },
    mentorProfile: {
      findUnique: jest.fn<
        Promise<{ approvalStatus: MentorApprovalStatus } | null>,
        [Prisma.MentorProfileFindUniqueArgs]
      >(),
    },
    codeSnippet: {
      create: jest.fn<Promise<unknown>, [Prisma.CodeSnippetCreateArgs]>(),
      findMany: jest.fn<Promise<unknown[]>, [Prisma.CodeSnippetFindManyArgs]>(),
      count: jest.fn<Promise<number>, [Prisma.CodeSnippetCountArgs]>(),
      updateMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.CodeSnippetUpdateManyArgs]
      >(),
      deleteMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.CodeSnippetDeleteManyArgs]
      >(),
      findFirst: jest.fn<Promise<unknown>, [Prisma.CodeSnippetFindFirstArgs]>(),
      findUnique: jest.fn<
        Promise<unknown>,
        [Prisma.CodeSnippetFindUniqueArgs]
      >(),
      findUniqueOrThrow: jest.fn<
        Promise<unknown>,
        [Prisma.CodeSnippetFindUniqueOrThrowArgs]
      >(),
    },
    snippetReview: {
      create: jest.fn<Promise<unknown>, [Prisma.SnippetReviewCreateArgs]>(),
    },
  };
  const service = new CodeSnippetService(prisma as unknown as PrismaService);
  const dto: CreateCodeSnippetDto = {
    title: 'Find duplicates',
    language: Language.TYPESCRIPT,
    code: '  const values = [1, 1];\n',
    description: 'Review this implementation',
    tagIds,
  };
  const tags = [
    { id: tagIds[0], name: 'React', slug: 'react' },
    { id: tagIds[1], name: 'Async/Await', slug: 'async-await' },
  ];
  const savedSnippet = {
    id: 's1',
    title: dto.title,
    language: dto.language,
    code: dto.code,
    description: dto.description,
    authorId: 'u1',
    status: SnippetStatus.PENDING_AI,
    submittedAt: new Date('2026-10-27T10:00:00Z'),
    tags: tags.map((tag) => ({ source: TagSource.USER, tag })),
  };

  function databaseError(code: string) {
    return new Prisma.PrismaClientKnownRequestError('Database error', {
      code,
      clientVersion: 'test',
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
    prisma.tag.findMany.mockResolvedValue(tagIds.map((id) => ({ id })));
    prisma.codeSnippet.create.mockResolvedValue(savedSnippet);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the authenticated author and server-controlled submission state', async () => {
    const now = new Date('2026-10-27T10:00:00Z');
    jest.useFakeTimers({ now });

    const result = await service.createCodeSnippet('u1', {
      ...dto,
      ...{
        authorId: 'another-user',
        assignedMentorId: 'another-user',
        status: SnippetStatus.COMPLETED,
        submittedAt: new Date(0),
      },
    });

    const { data } = prisma.codeSnippet.create.mock.calls[0][0];
    expect(data).toMatchObject({
      authorId: 'u1',
      code: dto.code,
      status: SnippetStatus.PENDING_AI,
      submittedAt: now,
    });
    expect(data).not.toHaveProperty('assignedMentorId');
    expect(data).not.toHaveProperty('tagIds');
    expect(result.data).toMatchObject({
      id: 's1',
      tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
    });
  });

  it('checks the selected IDs in one query and only connects existing tags', async () => {
    await service.createCodeSnippet('u1', dto);

    expect(prisma.tag.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.tag.findMany).toHaveBeenCalledWith({
      where: { id: { in: tagIds } },
      select: { id: true },
    });
    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
      create: tagIds.map((id) => ({
        source: TagSource.USER,
        tag: { connect: { id } },
      })),
    });
  });

  it('accepts an empty selection without querying tags', async () => {
    prisma.codeSnippet.create.mockResolvedValue({ ...savedSnippet, tags: [] });

    const result = await service.createCodeSnippet('u1', {
      ...dto,
      tagIds: [],
    });

    expect(prisma.tag.findMany).not.toHaveBeenCalled();
    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
      create: [],
    });
    expect(result.data.tags).toEqual([]);
  });

  it.each([{ existingTags: [] }, { existingTags: [{ id: tagIds[0] }] }])(
    'rejects missing selected tags before creating a snippet (%p)',
    async ({ existingTags }) => {
      prisma.tag.findMany.mockResolvedValue(existingTags);

      await expect(service.createCodeSnippet('u1', dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
    },
  );

  it('accepts tag lookup results in a different order', async () => {
    prisma.tag.findMany.mockResolvedValue(
      [...tagIds].reverse().map((id) => ({ id })),
    );

    await expect(service.createCodeSnippet('u1', dto)).resolves.toMatchObject({
      data: { id: 's1' },
    });
  });

  it.each(['P2025', 'P2018'])(
    'returns a validation error if a selected tag disappears during creation (%s)',
    async (code) => {
      prisma.codeSnippet.create.mockRejectedValue(databaseError(code));

      await expect(service.createCodeSnippet('u1', dto)).rejects.toThrow(
        'One or more selected tags no longer exist',
      );
      expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
    },
  );

  it('propagates lookup failures without creating a snippet', async () => {
    const error = new Error('Database unavailable');
    prisma.tag.findMany.mockRejectedValue(error);

    await expect(service.createCodeSnippet('u1', dto)).rejects.toBe(error);
    expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
  });

  it.each([
    new Error('Database unavailable'),
    databaseError('P2002'),
    databaseError('P2003'),
  ])(
    'propagates unrelated write failures without retrying (%p)',
    async (error) => {
      prisma.codeSnippet.create.mockRejectedValue(error);

      await expect(service.createCodeSnippet('u1', dto)).rejects.toBe(error);
      expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
    },
  );

  describe('deleteCodeSnippet', () => {
    it('atomically deletes a snippet owned by the user when in a deletable status', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.deleteCodeSnippet('u1', 's1')).resolves.toEqual({
        message: 'Code snippet deleted successfully',
      });

      expect(prisma.codeSnippet.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 's1',
          authorId: 'u1',
          status: {
            in: [
              SnippetStatus.DRAFT,
              SnippetStatus.PENDING_AI,
              SnippetStatus.AWAITING_MENTOR,
              SnippetStatus.REJECTED,
            ],
          },
        },
      });
      expect(prisma.codeSnippet.findFirst).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when snippet does not exist or belongs to another user', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue(null);

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new NotFoundException(
          'Snippet not found or you are not allowed to delete it',
        ),
      );
      expect(prisma.codeSnippet.findFirst).toHaveBeenCalledWith({
        where: { id: 's1', authorId: 'u1' },
        select: { status: true },
      });
    });

    it('throws ConflictException when snippet is under review', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
      });

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new ConflictException(
          'Cannot delete a snippet while it is under review',
        ),
      );
    });

    it('throws ConflictException when snippet is completed', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue({
        status: SnippetStatus.COMPLETED,
      });

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new ConflictException('Cannot delete a completed snippet'),
      );
    });
  });

  describe('getUserCodeSnippets', () => {
    const reviewedSummary = {
      id: 'review-1',
      verdict: ReviewVerdict.GOOD,
      createdAt: new Date('2026-11-29T12:00:00Z'),
    };
    const unreviewedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.AWAITING_MENTOR,
      review: null,
    };
    const reviewedSnippet = {
      ...savedSnippet,
      id: 's2',
      status: SnippetStatus.COMPLETED,
      completedAt: new Date('2026-11-29T12:00:00Z'),
      review: reviewedSummary,
    };

    it('returns paginated user snippets with lightweight review summary for reviewed snippets and null for unreviewed snippets', async () => {
      prisma.codeSnippet.findMany.mockResolvedValue([
        reviewedSnippet,
        unreviewedSnippet,
      ]);
      prisma.codeSnippet.count.mockResolvedValue(2);

      const result = await service.getUserCodeSnippets('u1', {});

      expect(prisma.codeSnippet.findMany).toHaveBeenCalledWith({
        where: { authorId: 'u1' },
        skip: 0,
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: userSnippetListInclude,
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: { authorId: 'u1' },
      });
      expect(result).toEqual({
        data: [
          {
            ...reviewedSnippet,
            tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
            review: reviewedSummary,
          },
          {
            ...unreviewedSnippet,
            tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
            review: null,
          },
        ],
        meta: {
          total: 2,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });
    });
  });

  describe('claimSnippet', () => {
    const mentorId = 'mentor-1';
    const snippetId = 's1';
    const claimedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.UNDER_REVIEW,
      assignedMentorId: mentorId,
      claimedAt: new Date('2026-10-27T11:00:00Z'),
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
    };

    beforeEach(() => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });
      prisma.codeSnippet.count.mockResolvedValue(0);
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
      prisma.codeSnippet.findUniqueOrThrow.mockResolvedValue(claimedSnippet);
    });

    it('atomically claims an awaiting snippet for an approved mentor', async () => {
      const now = new Date('2026-10-27T11:00:00Z');
      jest.useFakeTimers({ now });

      const result = await service.claimSnippet(mentorId, snippetId);

      expect(prisma.mentorProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mentorId },
        select: { approvalStatus: true },
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
      });
      expect(prisma.codeSnippet.updateMany).toHaveBeenCalledWith({
        where: {
          id: snippetId,
          status: SnippetStatus.AWAITING_MENTOR,
          assignedMentorId: null,
          authorId: { not: mentorId },
        },
        data: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
          claimedAt: now,
        },
      });
      expect(prisma.codeSnippet.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet claimed successfully',
        data: {
          ...claimedSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
        },
      });
    });

    it('rejects a mentor who has not submitted a mentor application', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue(null);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Submit your mentor application before claiming snippets',
        ),
      );
      expect(prisma.codeSnippet.count).not.toHaveBeenCalled();
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application is still pending', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.PENDING,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application must be approved before claiming snippets',
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application was rejected', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.REJECTED,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application was rejected and you cannot claim snippets',
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor who reached the active claim limit', async () => {
      prisma.codeSnippet.count.mockResolvedValue(MAX_ACTIVE_MENTOR_CLAIMS);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException(
          `You can only have up to ${MAX_ACTIVE_MENTOR_CLAIMS} active snippets under review at a time`,
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when snippet does not exist', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue(null);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new NotFoundException('Code snippet not found'),
      );
      expect(prisma.codeSnippet.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it('rejects claiming own code snippet', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.AWAITING_MENTOR,
        authorId: mentorId,
        assignedMentorId: null,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException('You cannot claim your own code snippet'),
      );
    });

    it('throws ConflictException when already claimed by the same mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
        authorId: 'u1',
        assignedMentorId: mentorId,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException('You have already claimed this code snippet'),
      );
    });

    it('throws ConflictException when already claimed by another mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
        authorId: 'u1',
        assignedMentorId: 'other-mentor',
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException(
          'Code snippet is already claimed by another mentor',
        ),
      );
    });

    it.each([
      SnippetStatus.DRAFT,
      SnippetStatus.PENDING_AI,
      SnippetStatus.COMPLETED,
      SnippetStatus.REJECTED,
    ])(
      'throws ConflictException when snippet is in %s status',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          authorId: 'u1',
          assignedMentorId: null,
        });

        await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
          new ConflictException(
            'Code snippet is not available for mentor review',
          ),
        );
      },
    );
  });

  describe('unclaimSnippet', () => {
    const mentorId = 'mentor-1';
    const snippetId = 's1';
    const unclaimedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.AWAITING_MENTOR,
      assignedMentorId: null,
      claimedAt: null,
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
    };

    beforeEach(() => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
      prisma.codeSnippet.findUniqueOrThrow.mockResolvedValue(unclaimedSnippet);
    });

    it('atomically releases an under-review snippet assigned to the mentor', async () => {
      const result = await service.unclaimSnippet(mentorId, snippetId);

      expect(prisma.codeSnippet.updateMany).toHaveBeenCalledWith({
        where: {
          id: snippetId,
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
        data: {
          assignedMentorId: null,
          status: SnippetStatus.AWAITING_MENTOR,
          claimedAt: null,
        },
      });
      expect(prisma.codeSnippet.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet unclaimed successfully',
        data: {
          ...unclaimedSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
        },
      });
    });

    it('throws NotFoundException when snippet does not exist', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue(null);

      await expect(service.unclaimSnippet(mentorId, snippetId)).rejects.toThrow(
        new NotFoundException('Code snippet not found'),
      );
      expect(prisma.codeSnippet.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it.each([SnippetStatus.UNDER_REVIEW, SnippetStatus.COMPLETED])(
      'throws ForbiddenException when snippet (%s) is assigned to another mentor',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          assignedMentorId: 'other-mentor',
        });

        await expect(
          service.unclaimSnippet(mentorId, snippetId),
        ).rejects.toThrow(
          new ForbiddenException(
            'You can only unclaim a code snippet assigned to you',
          ),
        );
      },
    );

    it('throws ConflictException when snippet is already completed by the mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.COMPLETED,
        assignedMentorId: mentorId,
      });

      await expect(service.unclaimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException('Cannot unclaim a completed code snippet'),
      );
    });

    it.each([
      SnippetStatus.DRAFT,
      SnippetStatus.PENDING_AI,
      SnippetStatus.AWAITING_MENTOR,
      SnippetStatus.REJECTED,
    ])(
      'throws ConflictException when snippet is in %s status',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          assignedMentorId: null,
        });

        await expect(
          service.unclaimSnippet(mentorId, snippetId),
        ).rejects.toThrow(
          new ConflictException('Code snippet is not currently under review'),
        );
      },
    );
  });

  describe('getMentorSnippets', () => {
    const mentorId = 'mentor-1';
    const queueSnippet = {
      ...savedSnippet,
      status: SnippetStatus.AWAITING_MENTOR,
      assignedMentorId: null,
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
    };

    beforeEach(() => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });
      prisma.codeSnippet.findMany.mockResolvedValue([queueSnippet]);
      prisma.codeSnippet.count.mockResolvedValue(1);
    });

    it('returns FIFO-ordered awaiting snippets with default pagination for an approved mentor', async () => {
      const result = await service.getMentorSnippets(mentorId, {});

      const expectedWhere = {
        status: SnippetStatus.AWAITING_MENTOR,
        assignedMentorId: null,
        authorId: { not: mentorId },
      };

      expect(prisma.mentorProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mentorId },
        select: { approvalStatus: true },
      });
      expect(prisma.codeSnippet.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 0,
        take: 10,
        orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }],
        include: mentorSnippetInclude,
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result).toEqual({
        data: [
          {
            ...queueSnippet,
            tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          },
        ],
        meta: {
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });
    });

    it('applies custom pagination, language, and tagId filters', async () => {
      prisma.codeSnippet.findMany.mockResolvedValue([]);
      prisma.codeSnippet.count.mockResolvedValue(25);

      const result = await service.getMentorSnippets(mentorId, {
        page: 2,
        limit: 5,
        language: Language.TYPESCRIPT,
        tagId: tagIds[0],
      });

      const expectedWhere = {
        status: SnippetStatus.AWAITING_MENTOR,
        assignedMentorId: null,
        authorId: { not: mentorId },
        language: Language.TYPESCRIPT,
        tags: { some: { tagId: tagIds[0] } },
      };

      expect(prisma.codeSnippet.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 5,
        take: 5,
        orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }],
        include: mentorSnippetInclude,
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result).toEqual({
        data: [],
        meta: {
          total: 25,
          page: 2,
          limit: 5,
          totalPages: 5,
        },
      });
    });

    it('returns zero totalPages when the queue is empty', async () => {
      prisma.codeSnippet.findMany.mockResolvedValue([]);
      prisma.codeSnippet.count.mockResolvedValue(0);

      const result = await service.getMentorSnippets(mentorId, {});

      expect(result).toEqual({
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        },
      });
    });

    it('rejects a mentor who has not submitted a mentor application', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue(null);

      await expect(service.getMentorSnippets(mentorId, {})).rejects.toThrow(
        new ForbiddenException(
          'Submit your mentor application before viewing the review queue',
        ),
      );
      expect(prisma.codeSnippet.findMany).not.toHaveBeenCalled();
      expect(prisma.codeSnippet.count).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application is still pending', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.PENDING,
      });

      await expect(service.getMentorSnippets(mentorId, {})).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application must be approved before viewing the review queue',
        ),
      );
      expect(prisma.codeSnippet.findMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application was rejected', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.REJECTED,
      });

      await expect(service.getMentorSnippets(mentorId, {})).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application was rejected and you cannot view the review queue',
        ),
      );
      expect(prisma.codeSnippet.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getClaimedSnippets', () => {
    const mentorId = 'mentor-1';
    const claimedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.UNDER_REVIEW,
      assignedMentorId: mentorId,
      claimedAt: new Date('2026-10-27T11:00:00Z'),
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
      review: null,
    };

    beforeEach(() => {
      prisma.codeSnippet.findMany.mockResolvedValue([claimedSnippet]);
      prisma.codeSnippet.count.mockResolvedValue(1);
    });

    it('returns assigned under-review and completed snippets with default pagination', async () => {
      const result = await service.getClaimedSnippets(mentorId, {});

      const expectedWhere = {
        assignedMentorId: mentorId,
        status: { in: [...MENTOR_CLAIMED_SNIPPET_STATUSES] },
      };

      expect(prisma.codeSnippet.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 0,
        take: 10,
        orderBy: [{ claimedAt: 'desc' }, { updatedAt: 'desc' }],
        include: claimedSnippetListInclude,
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result).toEqual({
        data: [
          {
            ...claimedSnippet,
            tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          },
        ],
        meta: {
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });
    });

    it('filters by status and applies custom pagination', async () => {
      const completedSnippet = {
        ...claimedSnippet,
        status: SnippetStatus.COMPLETED,
        completedAt: new Date('2026-10-28T11:00:00Z'),
        review: {
          id: 'review-1',
          verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
          createdAt: new Date('2026-10-28T11:00:00Z'),
        },
      };
      prisma.codeSnippet.findMany.mockResolvedValue([completedSnippet]);
      prisma.codeSnippet.count.mockResolvedValue(12);

      const result = await service.getClaimedSnippets(mentorId, {
        page: 2,
        limit: 5,
        status: SnippetStatus.COMPLETED,
      });

      const expectedWhere = {
        assignedMentorId: mentorId,
        status: SnippetStatus.COMPLETED,
      };

      expect(prisma.codeSnippet.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 5,
        take: 5,
        orderBy: [{ claimedAt: 'desc' }, { updatedAt: 'desc' }],
        include: claimedSnippetListInclude,
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result).toEqual({
        data: [
          {
            ...completedSnippet,
            tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          },
        ],
        meta: {
          total: 12,
          page: 2,
          limit: 5,
          totalPages: 3,
        },
      });
    });

    it('returns zero totalPages when mentor has no claimed snippets', async () => {
      prisma.codeSnippet.findMany.mockResolvedValue([]);
      prisma.codeSnippet.count.mockResolvedValue(0);

      const result = await service.getClaimedSnippets(mentorId, {});

      expect(result).toEqual({
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        },
      });
    });
  });

  describe('getCodeSnippetById', () => {
    const snippetId = 's1';
    const juniorUser: AuthUser = {
      id: 'u1',
      firstName: 'Ali',
      lastName: 'Khan',
      email: 'ali@test.com',
      role: UserRole.JUNIOR_DEVELOPER,
      status: UserStatus.ACTIVE,
      avatarUrl: null,
      avatarPublicId: null,
      createdAt: new Date('2026-10-20T00:00:00Z'),
      updatedAt: new Date('2026-10-20T00:00:00Z'),
    };
    const mentorUser: AuthUser = {
      ...juniorUser,
      id: 'mentor-1',
      email: 'mentor@test.com',
      role: UserRole.SENIOR_MENTOR,
    };
    const detailSnippet = {
      ...savedSnippet,
      status: SnippetStatus.AWAITING_MENTOR,
      assignedMentorId: null,
      author: {
        id: juniorUser.id,
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
      assignedMentor: null,
      review: null,
    };
    const completedReview = {
      id: 'review-1',
      snippetId,
      mentorId: mentorUser.id,
      verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
      summary: 'Use a Set for O(n) duplicate detection.',
      strengths: 'Clear function naming.',
      improvements: 'Avoid indexOf inside filter.',
      refactoredCode: 'const seen = new Set(items);',
      createdAt: new Date('2026-11-29T12:00:00Z'),
      updatedAt: new Date('2026-11-29T12:00:00Z'),
      mentor: {
        id: mentorUser.id,
        firstName: 'Sara',
        lastName: 'Ahmed',
        avatarUrl: null,
      },
      inlineComments: [
        {
          id: 'comment-1',
          reviewId: 'review-1',
          startLine: 1,
          endLine: 2,
          severity: CommentSeverity.WARNING,
          body: 'O(n^2) scan.',
          suggestedCode: 'const seen = new Set(items);',
          createdAt: new Date('2026-11-29T12:00:00Z'),
          updatedAt: new Date('2026-11-29T12:00:00Z'),
        },
      ],
    };

    it('includes full review details in snippetDetailInclude', () => {
      expect(snippetDetailInclude.review).toEqual({
        include: snippetReviewInclude,
      });
    });

    it('returns the snippet with flattened tags, participants, and null review when unreviewed for its junior author', async () => {
      prisma.codeSnippet.findFirst.mockResolvedValue(detailSnippet);

      const result = await service.getCodeSnippetById(juniorUser, snippetId);

      expect(prisma.codeSnippet.findFirst).toHaveBeenCalledWith({
        where: { id: snippetId, authorId: juniorUser.id },
        include: snippetDetailInclude,
      });
      expect(prisma.mentorProfile.findUnique).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: {
          ...detailSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          review: null,
        },
      });
    });

    it('returns full review details for a completed snippet to its junior author', async () => {
      const reviewedDetailSnippet = {
        ...detailSnippet,
        status: SnippetStatus.COMPLETED,
        assignedMentorId: mentorUser.id,
        assignedMentor: completedReview.mentor,
        review: completedReview,
      };
      prisma.codeSnippet.findFirst.mockResolvedValue(reviewedDetailSnippet);

      const result = await service.getCodeSnippetById(juniorUser, snippetId);

      expect(result).toEqual({
        data: {
          ...reviewedDetailSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          review: completedReview,
        },
      });
    });

    it('throws NotFoundException when junior requests a missing or unowned snippet', async () => {
      prisma.codeSnippet.findFirst.mockResolvedValue(null);

      await expect(
        service.getCodeSnippetById(juniorUser, snippetId),
      ).rejects.toThrow(new NotFoundException('Code snippet not found'));
    });

    it('allows a mentor to view a completed snippet assigned to them with full review details without checking approval', async () => {
      const assignedSnippet = {
        ...detailSnippet,
        status: SnippetStatus.COMPLETED,
        assignedMentorId: mentorUser.id,
        assignedMentor: completedReview.mentor,
        review: completedReview,
      };
      prisma.codeSnippet.findUnique.mockResolvedValue(assignedSnippet);

      const result = await service.getCodeSnippetById(mentorUser, snippetId);

      expect(prisma.codeSnippet.findUnique).toHaveBeenCalledWith({
        where: { id: snippetId },
        include: snippetDetailInclude,
      });
      expect(prisma.mentorProfile.findUnique).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: {
          ...assignedSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
          review: completedReview,
        },
      });
    });

    it('allows an approved mentor to preview a queued snippet', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue(detailSnippet);
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });

      const result = await service.getCodeSnippetById(mentorUser, snippetId);

      expect(prisma.mentorProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mentorUser.id },
        select: { approvalStatus: true },
      });
      expect(result).toEqual({
        data: {
          ...detailSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
        },
      });
    });

    it('rejects an unapproved mentor before revealing whether a non-assigned snippet exists', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue(null);
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.PENDING,
      });

      await expect(
        service.getCodeSnippetById(mentorUser, snippetId),
      ).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application must be approved before viewing queued snippets',
        ),
      );
    });

    it('throws NotFoundException when an approved mentor requests a non-existent snippet', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue(null);
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });

      await expect(
        service.getCodeSnippetById(mentorUser, snippetId),
      ).rejects.toThrow(new NotFoundException('Code snippet not found'));
    });

    it.each([
      { status: SnippetStatus.DRAFT, assignedMentorId: null },
      { status: SnippetStatus.PENDING_AI, assignedMentorId: null },
      { status: SnippetStatus.REJECTED, assignedMentorId: null },
      { status: SnippetStatus.UNDER_REVIEW, assignedMentorId: 'other-mentor' },
      { status: SnippetStatus.COMPLETED, assignedMentorId: 'other-mentor' },
    ])(
      'rejects an approved mentor from viewing an inaccessible snippet (%p)',
      async ({ status, assignedMentorId }) => {
        prisma.codeSnippet.findUnique.mockResolvedValue({
          ...detailSnippet,
          status,
          assignedMentorId,
        });
        prisma.mentorProfile.findUnique.mockResolvedValue({
          approvalStatus: MentorApprovalStatus.APPROVED,
        });

        await expect(
          service.getCodeSnippetById(mentorUser, snippetId),
        ).rejects.toThrow(
          new ForbiddenException(
            'You do not have permission to view this code snippet',
          ),
        );
      },
    );
  });

  describe('submitSnippetReview', () => {
    const mentorId = 'mentor-1';
    const snippetId = 's1';
    const reviewDto: SubmitSnippetReviewDto = {
      verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
      summary: 'Use a Set to reduce duplicate detection to O(n).',
      strengths: 'Readable function signature.',
      improvements: 'Avoid nested array scans.',
      refactoredCode:
        '  const seen = new Set<number>();\n  return Array.from(seen);\n',
      inlineComments: [
        {
          startLine: 1,
          endLine: 2,
          severity: CommentSeverity.WARNING,
          body: 'This causes O(n^2) time complexity.',
          suggestedCode: '  const seen = new Set(items);\n',
        },
        {
          startLine: 3,
          endLine: 3,
          body: 'Good return statement.',
        },
      ],
    };
    const underReviewSnippet = {
      code: 'function findDuplicates(items) {\n  return items.filter((x, i) => items.indexOf(x) !== i);\n}',
      status: SnippetStatus.UNDER_REVIEW,
      authorId: 'u1',
      assignedMentorId: mentorId,
    };
    const createdReview = {
      id: 'review-1',
      snippetId,
      mentorId,
      verdict: reviewDto.verdict,
      summary: reviewDto.summary,
      strengths: reviewDto.strengths ?? null,
      improvements: reviewDto.improvements ?? null,
      refactoredCode: reviewDto.refactoredCode ?? null,
      createdAt: new Date('2026-11-29T12:00:00Z'),
      updatedAt: new Date('2026-11-29T12:00:00Z'),
      mentor: {
        id: mentorId,
        firstName: 'Sara',
        lastName: 'Ahmed',
        avatarUrl: null,
      },
      inlineComments: [
        {
          id: 'comment-1',
          reviewId: 'review-1',
          startLine: 1,
          endLine: 2,
          severity: CommentSeverity.WARNING,
          body: 'This causes O(n^2) time complexity.',
          suggestedCode: '  const seen = new Set(items);\n',
          createdAt: new Date('2026-11-29T12:00:00Z'),
          updatedAt: new Date('2026-11-29T12:00:00Z'),
        },
        {
          id: 'comment-2',
          reviewId: 'review-1',
          startLine: 3,
          endLine: 3,
          severity: CommentSeverity.SUGGESTION,
          body: 'Good return statement.',
          suggestedCode: null,
          createdAt: new Date('2026-11-29T12:00:00Z'),
          updatedAt: new Date('2026-11-29T12:00:00Z'),
        },
      ],
    };

    beforeEach(() => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });
      prisma.codeSnippet.findUnique.mockResolvedValue(underReviewSnippet);
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
      prisma.snippetReview.create.mockResolvedValue(createdReview);
    });

    it('atomically completes the snippet and creates the review with inline comments', async () => {
      const now = new Date('2026-11-29T12:00:00Z');
      jest.useFakeTimers({ now });

      const result = await service.submitSnippetReview(
        mentorId,
        snippetId,
        reviewDto,
      );

      expect(prisma.mentorProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mentorId },
        select: { approvalStatus: true },
      });
      expect(prisma.codeSnippet.findUnique).toHaveBeenCalledWith({
        where: { id: snippetId },
        select: {
          code: true,
          status: true,
          authorId: true,
          assignedMentorId: true,
        },
      });
      expect(prisma.codeSnippet.updateMany).toHaveBeenCalledWith({
        where: {
          id: snippetId,
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
        data: {
          status: SnippetStatus.COMPLETED,
          completedAt: now,
        },
      });
      expect(prisma.snippetReview.create).toHaveBeenCalledWith({
        data: {
          snippetId,
          mentorId,
          verdict: reviewDto.verdict,
          summary: reviewDto.summary,
          strengths: reviewDto.strengths,
          improvements: reviewDto.improvements,
          refactoredCode: reviewDto.refactoredCode,
          inlineComments: {
            create: [
              {
                startLine: 1,
                endLine: 2,
                severity: CommentSeverity.WARNING,
                body: 'This causes O(n^2) time complexity.',
                suggestedCode: '  const seen = new Set(items);\n',
              },
              {
                startLine: 3,
                endLine: 3,
                severity: CommentSeverity.SUGGESTION,
                body: 'Good return statement.',
                suggestedCode: null,
              },
            ],
          },
        },
        include: snippetReviewInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet review submitted successfully',
        data: createdReview,
      });
    });

    it('submits a minimal review with null optional fields and no inline comments', async () => {
      const minimalReview = {
        ...createdReview,
        verdict: ReviewVerdict.GOOD,
        summary: 'Looks great!',
        strengths: null,
        improvements: null,
        refactoredCode: null,
        inlineComments: [],
      };
      prisma.snippetReview.create.mockResolvedValue(minimalReview);

      const result = await service.submitSnippetReview(mentorId, snippetId, {
        verdict: ReviewVerdict.GOOD,
        summary: 'Looks great!',
      });

      expect(prisma.snippetReview.create).toHaveBeenCalledWith({
        data: {
          snippetId,
          mentorId,
          verdict: ReviewVerdict.GOOD,
          summary: 'Looks great!',
          strengths: null,
          improvements: null,
          refactoredCode: null,
          inlineComments: {
            create: [],
          },
        },
        include: snippetReviewInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet review submitted successfully',
        data: minimalReview,
      });
    });

    it('supports CRLF line endings when validating inline comment line bounds', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue({
        ...underReviewSnippet,
        code: 'line 1\r\nline 2\r\nline 3',
      });

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).resolves.toMatchObject({
        message: 'Code snippet review submitted successfully',
      });
    });

    it('rejects a mentor who has not submitted a mentor application', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ForbiddenException(
          'Submit your mentor application before submitting reviews',
        ),
      );
      expect(prisma.codeSnippet.findUnique).not.toHaveBeenCalled();
      expect(prisma.snippetReview.create).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application is still pending', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.PENDING,
      });

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application must be approved before submitting reviews',
        ),
      );
      expect(prisma.codeSnippet.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application was rejected', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.REJECTED,
      });

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application was rejected and you cannot submit reviews',
        ),
      );
      expect(prisma.codeSnippet.findUnique).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when snippet does not exist', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue(null);

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(new NotFoundException('Code snippet not found'));
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
      expect(prisma.snippetReview.create).not.toHaveBeenCalled();
    });

    it('rejects reviewing own code snippet', async () => {
      prisma.codeSnippet.findUnique.mockResolvedValue({
        ...underReviewSnippet,
        authorId: mentorId,
      });

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ForbiddenException('You cannot review your own code snippet'),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it.each([SnippetStatus.UNDER_REVIEW, SnippetStatus.COMPLETED])(
      'rejects submitting a review for a snippet (%s) assigned to another mentor',
      async (status) => {
        prisma.codeSnippet.findUnique.mockResolvedValue({
          ...underReviewSnippet,
          status,
          assignedMentorId: 'other-mentor',
        });

        await expect(
          service.submitSnippetReview(mentorId, snippetId, reviewDto),
        ).rejects.toThrow(
          new ForbiddenException(
            'You can only submit a review for a code snippet assigned to you',
          ),
        );
        expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
      },
    );

    it.each([mentorId, null])(
      'throws ConflictException when snippet is already completed (assignedMentorId=%s)',
      async (assignedMentorId) => {
        prisma.codeSnippet.findUnique.mockResolvedValue({
          ...underReviewSnippet,
          status: SnippetStatus.COMPLETED,
          assignedMentorId,
        });

        await expect(
          service.submitSnippetReview(mentorId, snippetId, reviewDto),
        ).rejects.toThrow(
          new ConflictException(
            'A review has already been submitted for this code snippet',
          ),
        );
        expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
      },
    );

    it.each([
      { status: SnippetStatus.DRAFT, assignedMentorId: null },
      { status: SnippetStatus.PENDING_AI, assignedMentorId: null },
      { status: SnippetStatus.AWAITING_MENTOR, assignedMentorId: null },
      { status: SnippetStatus.REJECTED, assignedMentorId: null },
      { status: SnippetStatus.UNDER_REVIEW, assignedMentorId: null },
    ])(
      'throws ConflictException when snippet is not claimed and under review (%p)',
      async ({ status, assignedMentorId }) => {
        prisma.codeSnippet.findUnique.mockResolvedValue({
          ...underReviewSnippet,
          status,
          assignedMentorId,
        });

        await expect(
          service.submitSnippetReview(mentorId, snippetId, reviewDto),
        ).rejects.toThrow(
          new ConflictException(
            'Code snippet must be claimed and under review before submitting a review',
          ),
        );
        expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
      },
    );

    it('rejects inline comments whose line range exceeds the snippet line count', async () => {
      await expect(
        service.submitSnippetReview(mentorId, snippetId, {
          ...reviewDto,
          inlineComments: [
            {
              startLine: 2,
              endLine: 4,
              body: 'Out of bounds line reference',
            },
          ],
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'Inline comment line range (2-4) exceeds snippet line count (3)',
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
      expect(prisma.snippetReview.create).not.toHaveBeenCalled();
    });

    it('throws ConflictException if the snippet state changed concurrently before completion', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ConflictException('Code snippet is no longer under review by you'),
      );
      expect(prisma.snippetReview.create).not.toHaveBeenCalled();
    });

    it('maps Prisma P2002 unique violation to ConflictException', async () => {
      prisma.snippetReview.create.mockRejectedValue(databaseError('P2002'));

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toThrow(
        new ConflictException(
          'A review has already been submitted for this code snippet',
        ),
      );
    });

    it('propagates unrelated database failures', async () => {
      const error = new Error('Database unavailable');
      prisma.snippetReview.create.mockRejectedValue(error);

      await expect(
        service.submitSnippetReview(mentorId, snippetId, reviewDto),
      ).rejects.toBe(error);
    });
  });
});
