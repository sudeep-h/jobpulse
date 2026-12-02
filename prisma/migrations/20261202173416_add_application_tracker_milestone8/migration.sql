-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "interview_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "resume_job_matches" ADD COLUMN     "apply_kit_generated_at" TIMESTAMP(3),
ADD COLUMN     "apply_kit_json" JSONB;

-- CreateIndex
CREATE INDEX "applications_user_id_updated_at_idx" ON "applications"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "applications_user_id_next_follow_up_at_idx" ON "applications"("user_id", "next_follow_up_at");

-- CreateIndex
CREATE INDEX "resume_job_matches_user_id_apply_kit_generated_at_idx" ON "resume_job_matches"("user_id", "apply_kit_generated_at");
