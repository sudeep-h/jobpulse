-- AlterTable
ALTER TABLE "job_sources" ADD COLUMN     "paused_reason" TEXT;

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "closed_at" TIMESTAMP(3);

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex (trigram GIN indexes for fast ILIKE / contains search on /jobs?q=...)
CREATE INDEX IF NOT EXISTS "jobs_title_trgm_idx" ON "jobs" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "jobs_location_raw_trgm_idx" ON "jobs" USING GIN ("location_raw" gin_trgm_ops);
