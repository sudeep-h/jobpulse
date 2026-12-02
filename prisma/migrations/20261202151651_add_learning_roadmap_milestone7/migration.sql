/*
  Warnings:

  - Made the column `estimated_hours` on table `learning_roadmap_items` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "RoadmapItemPriority" AS ENUM ('P0_REQUIRED', 'P1_TRANSFERABLE', 'P2_PREFERRED');

-- DropIndex
DROP INDEX "learning_roadmap_items_roadmap_id_normalized_skill_key";

-- AlterTable
ALTER TABLE "learning_roadmap_items" ADD COLUMN     "bridge_from_skill" TEXT,
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "priority" "RoadmapItemPriority" NOT NULL DEFAULT 'P0_REQUIRED',
ADD COLUMN     "resources_json" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "suggested_project" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "priority_order" SET DEFAULT 0,
ALTER COLUMN "estimated_hours" SET NOT NULL,
ALTER COLUMN "estimated_hours" SET DEFAULT 8;

-- AlterTable
ALTER TABLE "learning_roadmaps" ADD COLUMN     "ai_enriched_at" TIMESTAMP(3),
ADD COLUMN     "completion_percent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "job_id" TEXT,
ADD COLUMN     "resume_version_id" TEXT,
ADD COLUMN     "summary" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "target_skill" TEXT,
ADD COLUMN     "total_estimated_hours" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "target_role" SET DEFAULT '';

-- CreateIndex
CREATE INDEX "learning_roadmap_items_roadmap_id_sort_order_idx" ON "learning_roadmap_items"("roadmap_id", "sort_order");

-- CreateIndex
CREATE INDEX "learning_roadmaps_user_id_updated_at_idx" ON "learning_roadmaps"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "learning_roadmaps_user_id_job_id_resume_version_id_idx" ON "learning_roadmaps"("user_id", "job_id", "resume_version_id");

-- CreateIndex
CREATE INDEX "learning_roadmaps_user_id_target_skill_resume_version_id_idx" ON "learning_roadmaps"("user_id", "target_skill", "resume_version_id");

-- CreateIndex
CREATE INDEX "learning_roadmaps_job_id_idx" ON "learning_roadmaps"("job_id");

-- AddForeignKey
ALTER TABLE "learning_roadmaps" ADD CONSTRAINT "learning_roadmaps_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_roadmaps" ADD CONSTRAINT "learning_roadmaps_resume_version_id_fkey" FOREIGN KEY ("resume_version_id") REFERENCES "resume_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
