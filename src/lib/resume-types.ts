export const MAX_RESUMES_PER_USER = 10;
export const MAX_RESUME_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
export const PDF_MIME_TYPE = "application/pdf";
export const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type AllowedResumeMimeType = typeof PDF_MIME_TYPE | typeof DOCX_MIME_TYPE;
export type SkillSectionSource = "experience" | "skills_section" | "general";

export interface ExtractedResumeSkill {
  name: string;
  source: SkillSectionSource;
}

export interface ResumeVersionSummary {
  id: string;
  label: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageKey: string;
  isDefault: boolean;
  extractedSkills: ExtractedResumeSkill[];
  estimatedYears: number | null;
  detectedRoles: string[];
  createdAt: string;
  updatedAt: string;
}
