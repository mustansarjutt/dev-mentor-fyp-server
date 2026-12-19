import { CommentSeverity, ReviewVerdict } from '@app/prisma';
import { z } from 'zod';
import {
  MAX_AI_INLINE_COMMENTS,
  MAX_AI_LIST_ITEMS,
  MAX_AI_TAGS,
} from './ai-review.constants';

export const aiReviewOutputSchema = z.object({
  isValidSubmission: z
    .boolean()
    .describe(
      'false only when the submission cannot be reviewed as code in the declared language',
    ),
  rejectionReason: z
    .string()
    .nullable()
    .describe('Why the submission was rejected; null when it is valid'),
  verdict: z.enum(ReviewVerdict),
  score: z.number().int().min(0).max(100).describe('Overall quality, 0-100'),
  summary: z.string().describe('Two to four sentence overview of the review'),
  strengths: z
    .array(z.string())
    .max(MAX_AI_LIST_ITEMS)
    .describe('What the author did well'),
  improvements: z
    .array(z.string())
    .max(MAX_AI_LIST_ITEMS)
    .describe('The most valuable changes the author should make'),
  inlineComments: z
    .array(
      z.object({
        startLine: z.number().int().min(1),
        endLine: z.number().int().min(1),
        severity: z.enum(CommentSeverity),
        body: z.string(),
        suggestedCode: z.string().nullable(),
      }),
    )
    .max(MAX_AI_INLINE_COMMENTS),
  refactoredCode: z
    .string()
    .nullable()
    .describe('A complete improved version of the code, or null'),
  suggestedTagSlugs: z
    .array(z.string())
    .max(MAX_AI_TAGS)
    .describe('Slugs chosen only from the allowed tag list'),
});

export type AiReviewOutput = z.infer<typeof aiReviewOutputSchema>;
