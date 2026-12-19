import type { Prisma, TagSource } from '@app/prisma';
import { NotFoundException } from '@nestjs/common';

export interface SnippetWithTags {
  tags: {
    source: TagSource;
    tag: { id: string; name: string; slug: string };
  }[];
}

export function formatSnippet<T extends SnippetWithTags>(snippet: T) {
  return {
    ...snippet,
    tags: snippet.tags.map(({ tag, source }) => ({ ...tag, source })),
  };
}

export function splitCodeLines(code: string) {
  return code.replace(/\r?\n$/, '').split(/\r?\n/);
}

export function countCodeLines(code: string) {
  return splitCodeLines(code).length;
}

export async function findSnippetStateOrThrow(
  client: Pick<Prisma.TransactionClient, 'codeSnippet'>,
  snippetId: string,
  where: Prisma.CodeSnippetWhereInput = {},
) {
  const snippet = await client.codeSnippet.findFirst({
    where: { ...where, id: snippetId },
    select: { status: true, authorId: true, assignedMentorId: true },
  });

  if (!snippet) {
    throw new NotFoundException('Code snippet not found');
  }

  return snippet;
}
