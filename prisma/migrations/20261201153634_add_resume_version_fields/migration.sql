-- AlterTable
ALTER TABLE "resume_versions" ADD COLUMN     "detected_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "extracted_skills" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "is_default" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "label" TEXT NOT NULL DEFAULT 'Resume',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "resume_versions_user_id_is_default_idx" ON "resume_versions"("user_id", "is_default");
