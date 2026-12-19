-- CreateEnum
CREATE TYPE "AiReviewStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "CodeSnippet" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "AiReview" (
    "id" TEXT NOT NULL,
    "snippetId" TEXT NOT NULL,
    "status" "AiReviewStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),
    "rejectionReason" TEXT,
    "verdict" "ReviewVerdict",
    "score" INTEGER,
    "summary" TEXT,
    "strengths" TEXT,
    "improvements" TEXT,
    "refactoredCode" TEXT,
    "provider" VARCHAR(32),
    "model" VARCHAR(100),
    "promptVersion" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiReviewComment" (
    "id" TEXT NOT NULL,
    "aiReviewId" TEXT NOT NULL,
    "startLine" INTEGER NOT NULL,
    "endLine" INTEGER NOT NULL,
    "severity" "CommentSeverity" NOT NULL DEFAULT 'SUGGESTION',
    "body" TEXT NOT NULL,
    "suggestedCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiReviewComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiReview_snippetId_key" ON "AiReview"("snippetId");

-- CreateIndex
CREATE INDEX "AiReview_status_updatedAt_idx" ON "AiReview"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "AiReviewComment_aiReviewId_startLine_idx" ON "AiReviewComment"("aiReviewId", "startLine");

-- AddForeignKey
ALTER TABLE "AiReview" ADD CONSTRAINT "AiReview_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "CodeSnippet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiReviewComment" ADD CONSTRAINT "AiReviewComment_aiReviewId_fkey" FOREIGN KEY ("aiReviewId") REFERENCES "AiReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill
INSERT INTO "AiReview" ("id", "snippetId", "status", "attempts", "createdAt", "updatedAt")
SELECT gen_random_uuid(), "id", 'QUEUED', 0, now(), now()
FROM "CodeSnippet"
WHERE "status" = 'PENDING_AI';
