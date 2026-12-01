-- CreateTable
CREATE TABLE "resume_job_matches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "resume_version_id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "breakdown_json" JSONB NOT NULL,
    "ai_analysis_json" JSONB,
    "ai_generated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resume_job_matches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "resume_job_matches_user_id_ai_generated_at_idx" ON "resume_job_matches"("user_id", "ai_generated_at");

-- CreateIndex
CREATE INDEX "resume_job_matches_job_id_idx" ON "resume_job_matches"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "resume_job_matches_resume_version_id_job_id_key" ON "resume_job_matches"("resume_version_id", "job_id");

-- AddForeignKey
ALTER TABLE "resume_job_matches" ADD CONSTRAINT "resume_job_matches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_job_matches" ADD CONSTRAINT "resume_job_matches_resume_version_id_fkey" FOREIGN KEY ("resume_version_id") REFERENCES "resume_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_job_matches" ADD CONSTRAINT "resume_job_matches_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
