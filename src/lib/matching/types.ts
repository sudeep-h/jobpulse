import type { ExtractedResumeSkill } from "@/lib/resume-types";

export type MatchTier = "strong" | "good" | "stretch" | "low";

export interface PartialSkillMatch {
  jobSkill: string;
  resumeSkill: string;
}

export interface CategoryScores {
  requiredSkills: number;
  preferredSkills: number;
  experience: number;
  role: number;
  location: number;
}

export interface DeterministicMatchResult {
  overallScore: number;
  tier: MatchTier;
  categoryScores: CategoryScores;
  requiredSkillsWeight: number;
  preferredSkillsWeight: number;
  matchedSkills: string[];
  partialSkills: PartialSkillMatch[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  requiredSkillsCount: number;
  preferredSkillsCount: number;
  experienceSummary: string;
  reasons: string[];
}

export type AiFitVerdict = "Strong Fit" | "Good Fit" | "Stretch Role" | "Significant Gap";

export interface AiVerifiedStrength {
  point: string;
  resumeEvidence: string;
}

export interface AiImplicitGap {
  gap: string;
  jobRequirement: string;
  suggestion: string;
}

export interface AiDeepAnalysis {
  fitVerdict: AiFitVerdict;
  contextualAdjustment: number;
  verifiedStrengths: AiVerifiedStrength[];
  implicitGaps: AiImplicitGap[];
  resumeTailoringTips: string[];
}

export interface MatchResumeInput {
  id: string;
  label: string;
  extractedSkills: ExtractedResumeSkill[];
  estimatedYears: number | null;
  detectedRoles: string[];
  parsedText?: string | null;
}

export interface MatchJobInput {
  id: string;
  title: string;
  companyName?: string;
  locationRaw: string;
  city: string | null;
  country: string;
  workMode: string;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  descriptionText?: string | null;
  skills: Array<{ skillName: string; isRequired?: boolean }>;
}

export interface MatchUserProfileInput {
  experienceYears?: number | null;
  preferredLocations?: string[];
  preferredWorkModes?: string[];
  targetRoles?: string[];
}

export interface MatchComputationInput {
  resume: MatchResumeInput;
  job: MatchJobInput;
  userProfile?: MatchUserProfileInput | null;
}

/**
 * Modular interface allowing deterministic, vector/embedding, or hybrid
 * scorers to plug into the matching pipeline uniformly.
 */
export interface MatchingProvider {
  readonly id: string;
  score(
    input: MatchComputationInput,
  ): Promise<DeterministicMatchResult> | DeterministicMatchResult;
}

export interface AiQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
}

export interface JobMatchResponse {
  resume: {
    id: string;
    label: string;
    isDefault: boolean;
  };
  match: DeterministicMatchResult;
  aiAnalysis: AiDeepAnalysis | null;
  aiGeneratedAt: string | null;
  aiQuota: AiQuotaStatus;
  aiConfigured: boolean;
}

export interface ApplyKitBulletDiffDto {
  originalBullet: string;
  suggestedBullet: string;
  targetSkill: string;
  rationale: string;
}

export interface ApplyKitReferralDmDto {
  subject: string;
  message: string;
}

export interface ApplyReadyKitDto {
  bulletDiffs: ApplyKitBulletDiffDto[];
  referralDm: ApplyKitReferralDmDto;
  recruiterPitch: string;
  checklist: string[];
}

export interface ApplyKitResponseDto {
  resume: {
    id: string;
    label: string;
    isDefault: boolean;
  };
  kit: ApplyReadyKitDto | null;
  fallbackChecklist: string[];
  generatedAt: string | null;
  aiQuota: AiQuotaStatus;
  aiConfigured: boolean;
  notice?: string;
}


export interface BatchJobMatchSummary {
  jobId: string;
  overallScore: number;
  tier: MatchTier;
  matchedCount: number;
  totalRequired: number;
  matchedSkills?: string[];
}
