-- CreateEnum
CREATE TYPE "ReviewVerdict" AS ENUM ('GOOD', 'NEEDS_IMPROVEMENT', 'CRITICAL_ISSUES');

-- CreateEnum
CREATE TYPE "CommentSeverity" AS ENUM ('PRAISE', 'SUGGESTION', 'WARNING', 'ISSUE');

-- CreateTable
CREATE TABLE "SnippetReview" (
    "id" TEXT NOT NULL,
    "snippetId" TEXT NOT NULL,
    "mentorId" TEXT,
    "verdict" "ReviewVerdict" NOT NULL,
    "summary" TEXT NOT NULL,
    "strengths" TEXT,
    "improvements" TEXT,
    "refactoredCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SnippetReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewInlineComment" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "startLine" INTEGER NOT NULL,
    "endLine" INTEGER NOT NULL,
    "severity" "CommentSeverity" NOT NULL DEFAULT 'SUGGESTION',
    "body" TEXT NOT NULL,
    "suggestedCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewInlineComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SnippetReview_snippetId_key" ON "SnippetReview"("snippetId");

-- CreateIndex
CREATE INDEX "SnippetReview_mentorId_createdAt_idx" ON "SnippetReview"("mentorId", "createdAt");

-- CreateIndex
CREATE INDEX "ReviewInlineComment_reviewId_startLine_endLine_idx" ON "ReviewInlineComment"("reviewId", "startLine", "endLine");

-- AddForeignKey
ALTER TABLE "SnippetReview" ADD CONSTRAINT "SnippetReview_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "CodeSnippet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SnippetReview" ADD CONSTRAINT "SnippetReview_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewInlineComment" ADD CONSTRAINT "ReviewInlineComment_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "SnippetReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;
