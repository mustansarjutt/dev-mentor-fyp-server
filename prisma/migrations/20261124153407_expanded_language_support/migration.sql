-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Language" ADD VALUE 'GO';
ALTER TYPE "Language" ADD VALUE 'RUST';
ALTER TYPE "Language" ADD VALUE 'PHP';
ALTER TYPE "Language" ADD VALUE 'SQL';
ALTER TYPE "Language" ADD VALUE 'HTML';
ALTER TYPE "Language" ADD VALUE 'CSS';
ALTER TYPE "Language" ADD VALUE 'JSON';
