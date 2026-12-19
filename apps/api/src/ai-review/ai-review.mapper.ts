import { CommentSeverity, Language, ReviewVerdict } from '@app/prisma';
import {
  MAX_INLINE_COMMENT_BODY_LENGTH,
  MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH,
  MAX_REVIEW_REFACTORED_CODE_LENGTH,
  MAX_REVIEW_SECTION_LENGTH,
  MAX_REVIEW_SUMMARY_LENGTH,
} from '../code-snippet/code-snippet.constants';
import { countCodeLines } from '../code-snippet/code-snippet.utils';
import {
  MAX_AI_INLINE_COMMENTS,
  MAX_AI_LIST_ITEM_LENGTH,
  MAX_AI_LIST_ITEMS,
  MAX_AI_REJECTION_REASON_LENGTH,
  MAX_AI_TAGS,
} from './ai-review.constants';
import { LANGUAGE_LABELS } from './ai-review.prompt';
import type { AiReviewOutput } from './ai-review.schema';

export interface AiReviewComment {
  startLine: number;
  endLine: number;
  severity: CommentSeverity;
  body: string;
  suggestedCode: string | null;
}

export interface SanitizedAiReview {
  isValid: boolean;
  rejectionReason: string | null;
  verdict: ReviewVerdict;
  score: number;
  summary: string;
  strengths: string | null;
  improvements: string | null;
  refactoredCode: string | null;
  inlineComments: AiReviewComment[];
  tagSlugs: string[];
}

export function sanitizeAiReview(
  output: AiReviewOutput,
  snippet: { code: string; language: Language },
): SanitizedAiReview {
  const summary = truncate(output.summary.trim(), MAX_REVIEW_SUMMARY_LENGTH);

  if (!output.isValidSubmission) {
    return {
      isValid: false,
      rejectionReason: truncate(
        output.rejectionReason?.trim() ||
          `This submission does not look like reviewable ${LANGUAGE_LABELS[snippet.language]} code.`,
        MAX_AI_REJECTION_REASON_LENGTH,
      ),
      verdict: ReviewVerdict.CRITICAL_ISSUES,
      score: 0,
      summary,
      strengths: null,
      improvements: null,
      refactoredCode: null,
      inlineComments: [],
      tagSlugs: [],
    };
  }

  const totalLines = countCodeLines(snippet.code);

  return {
    isValid: true,
    rejectionReason: null,
    verdict: output.verdict,
    score: Math.min(100, Math.max(0, Math.round(output.score))),
    summary,
    strengths: toMarkdownList(output.strengths),
    improvements: toMarkdownList(output.improvements),
    refactoredCode: codeWithinLimit(
      output.refactoredCode,
      MAX_REVIEW_REFACTORED_CODE_LENGTH,
    ),
    inlineComments: output.inlineComments
      .filter(
        (comment) =>
          comment.startLine >= 1 &&
          comment.endLine >= comment.startLine &&
          comment.endLine <= totalLines &&
          comment.body.trim().length > 0,
      )
      .slice(0, MAX_AI_INLINE_COMMENTS)
      .map((comment) => ({
        startLine: comment.startLine,
        endLine: comment.endLine,
        severity: comment.severity,
        body: truncate(comment.body.trim(), MAX_INLINE_COMMENT_BODY_LENGTH),
        suggestedCode: codeWithinLimit(
          comment.suggestedCode,
          MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH,
        ),
      })),
    tagSlugs: [
      ...new Set(
        output.suggestedTagSlugs
          .map((slug) => slug.trim().toLowerCase())
          .filter(Boolean),
      ),
    ].slice(0, MAX_AI_TAGS),
  };
}

function toMarkdownList(items: string[]) {
  const lines = items
    .map((item) => truncate(item.trim(), MAX_AI_LIST_ITEM_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_AI_LIST_ITEMS)
    .map((item) => `- ${item}`);

  return lines.length
    ? truncate(lines.join('\n'), MAX_REVIEW_SECTION_LENGTH)
    : null;
}

function codeWithinLimit(code: string | null, maxLength: number) {
  if (!code?.trim() || code.length > maxLength) {
    return null;
  }

  return code;
}

function truncate(value: string, maxLength: number) {
  return value.length > maxLength
    ? `${value.slice(0, maxLength - 1).trimEnd()}…`
    : value;
}
