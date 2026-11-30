/*
  Warnings:

  - You are about to drop the column `jobs_expired` on the `ingestion_runs` table. All the data in the column will be lost.
  - You are about to drop the column `content_hash` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `job_id` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `location_raw` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `raw_payload` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `salary_max_inr` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `salary_min_inr` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `job_snapshots` table. All the data in the column will be lost.
  - You are about to drop the column `work_mode` on the `job_snapshots` table. All the data in the column will be lost.
  - Added the required column `snapshot_date` to the `job_snapshots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `fingerprint` to the `jobs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `job_url` to the `jobs` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('VERIFIED', 'PENDING', 'FAILED', 'UNVERIFIED');

-- CreateEnum
CREATE TYPE "ComplianceStatus" AS ENUM ('APPROVED', 'PENDING', 'REVIEW_REQUIRED', 'RESTRICTED');

-- DropForeignKey
ALTER TABLE "job_snapshots" DROP CONSTRAINT "job_snapshots_job_id_fkey";

-- DropIndex
DROP INDEX "job_snapshots_job_id_captured_at_idx";

-- DropIndex
DROP INDEX "job_snapshots_status_idx";

-- AlterTable
ALTER TABLE "ingestion_runs" DROP COLUMN "jobs_expired",
ADD COLUMN     "duration_ms" INTEGER,
ADD COLUMN     "jobs_closed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "jobs_failed" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "job_snapshots" DROP COLUMN "content_hash",
DROP COLUMN "job_id",
DROP COLUMN "location_raw",
DROP COLUMN "raw_payload",
DROP COLUMN "salary_max_inr",
DROP COLUMN "salary_min_inr",
DROP COLUMN "status",
DROP COLUMN "title",
DROP COLUMN "work_mode",
ADD COLUMN     "city_breakdown" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "hybrid_jobs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "india_jobs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "job_source_id" TEXT,
ADD COLUMN     "jobs_closed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "jobs_with_salary" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "onsite_jobs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "remote_jobs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "snapshot_date" DATE NOT NULL,
ADD COLUMN     "top_skills" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "total_active_jobs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unknown_mode_jobs" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "job_sources" ADD COLUMN     "compliance_status" "ComplianceStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_error" TEXT,
ADD COLUMN     "polling_interval_minutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "verification_status" "VerificationStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "fingerprint" TEXT NOT NULL,
ADD COLUMN     "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "job_url" TEXT NOT NULL,
ADD COLUMN     "last_verified_at" TIMESTAMP(3),
ADD COLUMN     "missing_run_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "office" TEXT,
ADD COLUMN     "salary_interval" TEXT,
ADD COLUMN     "salary_max" INTEGER,
ADD COLUMN     "salary_min" INTEGER,
ADD COLUMN     "team" TEXT,
ALTER COLUMN "country" SET DEFAULT 'Unknown',
ALTER COLUMN "work_mode" SET DEFAULT 'UNKNOWN';

-- AlterTable
ALTER TABLE "user_profiles" ALTER COLUMN "preferred_work_mode" SET DEFAULT 'UNKNOWN';

-- CreateIndex
CREATE INDEX "job_snapshots_snapshot_date_idx" ON "job_snapshots"("snapshot_date");

-- CreateIndex
CREATE INDEX "job_snapshots_job_source_id_snapshot_date_idx" ON "job_snapshots"("job_source_id", "snapshot_date");

-- CreateIndex
CREATE INDEX "job_snapshots_ingestion_run_id_idx" ON "job_snapshots"("ingestion_run_id");

-- CreateIndex
CREATE INDEX "job_sources_verification_status_idx" ON "job_sources"("verification_status");

-- CreateIndex
CREATE INDEX "jobs_company_id_fingerprint_idx" ON "jobs"("company_id", "fingerprint");

-- AddForeignKey
ALTER TABLE "job_snapshots" ADD CONSTRAINT "job_snapshots_job_source_id_fkey" FOREIGN KEY ("job_source_id") REFERENCES "job_sources"("id") ON DELETE SET NULL ON UPDATE CASCADE;
