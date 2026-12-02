-- CreateEnum
CREATE TYPE "JobLifecycleEventType" AS ENUM ('OPENED', 'REPOSTED', 'CLOSED');

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "last_reopened_at" TIMESTAMP(3),
ADD COLUMN     "repost_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "job_lifecycle_events" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "event_type" "JobLifecycleEventType" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_lifecycle_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_snapshots" (
    "id" TEXT NOT NULL,
    "snapshot_key" TEXT NOT NULL,
    "ingestion_run_id" TEXT,
    "total_open_jobs" INTEGER NOT NULL,
    "fresh_jobs_24h" INTEGER NOT NULL,
    "ghost_risk_count" INTEGER NOT NULL,
    "payload_json" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_lifecycle_events_company_id_created_at_idx" ON "job_lifecycle_events"("company_id", "created_at");

-- CreateIndex
CREATE INDEX "job_lifecycle_events_event_type_created_at_idx" ON "job_lifecycle_events"("event_type", "created_at");

-- CreateIndex
CREATE INDEX "job_lifecycle_events_job_id_created_at_idx" ON "job_lifecycle_events"("job_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "market_snapshots_snapshot_key_key" ON "market_snapshots"("snapshot_key");

-- CreateIndex
CREATE INDEX "jobs_company_id_status_idx" ON "jobs"("company_id", "status");

-- CreateIndex
CREATE INDEX "jobs_status_first_seen_at_idx" ON "jobs"("status", "first_seen_at");

-- AddForeignKey
ALTER TABLE "job_lifecycle_events" ADD CONSTRAINT "job_lifecycle_events_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_lifecycle_events" ADD CONSTRAINT "job_lifecycle_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill first_seen_at for pre-existing jobs so older roles don't appear as "Just Opened"
UPDATE "jobs"
SET "first_seen_at" = COALESCE("published_at", "created_at", NOW());
