import { z } from "zod";
import { callGeminiJson } from "@/lib/gemini";
import type {
  AiDeepAnalysis,
  DeterministicMatchResult,
  MatchJobInput,
  MatchResumeInput,
} from "@/lib/matching/types";

const MAX_RESUME_CHARS = 10000;
const MAX_JOB_DESC_CHARS = 8000;

export const aiDeepAnalysisSchema = z.object({
  fitVerdict: z.enum(["Strong Fit", "Good Fit", "Stretch Role", "Significant Gap"]),
  contextualAdjustment: z.coerce
    .number()
    .transform((value) => Math.max(-10, Math.min(10, Math.round(value)))),
  verifiedStrengths: z
    .array(
      z.object({
        point: z.string().trim().min(1).max(240),
        resumeEvidence: z.string().trim().min(1).max(320),
      }),
    )
    .max(5),
  implicitGaps: z
    .array(
      z.object({
        gap: z.string().trim().min(1).max(240),
        jobRequirement: z.string().trim().min(1).max(240),
        suggestion: z.string().trim().min(1).max(320),
      }),
    )
    .max(5),
  resumeTailoringTips: z.array(z.string().trim().min(1).max(280)).max(3),
});

export type AiAnalyzerResult =
  | { ok: true; analysis: AiDeepAnalysis }
  | {
      ok: false;
      code: "UNCONFIGURED" | "RATE_LIMITED" | "TIMEOUT" | "UPSTREAM_ERROR";
      message: string;
    };

function buildGeminiPrompt(params: {
  resume: MatchResumeInput;
  job: MatchJobInput;
  deterministicResult: DeterministicMatchResult;
}): string {
  const { resume, job, deterministicResult } = params;
  const resumeText = (resume.parsedText ?? "").slice(0, MAX_RESUME_CHARS);
  const jobDesc = (job.descriptionText ?? "").slice(0, MAX_JOB_DESC_CHARS);

  return `You are an objective, evidence-grounded technical career analyst reviewing a candidate resume against a real job posting.
Return ONLY valid JSON matching this exact schema:
{
  "fitVerdict": "Strong Fit" | "Good Fit" | "Stretch Role" | "Significant Gap",
  "contextualAdjustment": integer between -10 and 10,
  "verifiedStrengths": [{ "point": string, "resumeEvidence": string }],
  "implicitGaps": [{ "gap": string, "jobRequirement": string, "suggestion": string }],
  "resumeTailoringTips": [string]
}

Rules:
- Never fabricate skills, metrics, employers, or years not present in the resume text.
- Every "resumeEvidence" must quote or directly cite concrete facts from the resume text.
- Keep "resumeTailoringTips" to at most 3 actionable bullet-level improvements.
- "contextualAdjustment" is a small bounded adjustment (-10 to +10) reflecting nuance beyond keyword overlap (e.g. architectural scale, domain depth, seniority mismatch).

Deterministic baseline:
- Score: ${deterministicResult.overallScore}/100 (${deterministicResult.tier})
- Matched Skills: ${deterministicResult.matchedSkills.join(", ") || "None"}
- Partial/Transferable Skills: ${deterministicResult.partialSkills.map((p) => `${p.resumeSkill} -> ${p.jobSkill}`).join(", ") || "None"}
- Missing Required Skills: ${deterministicResult.missingRequiredSkills.join(", ") || "None"}
- Experience Summary: ${deterministicResult.experienceSummary}

Job Posting:
- Title: ${job.title}
- Company: ${job.companyName ?? "Employer"}
- Location: ${job.city ?? job.locationRaw} (${job.workMode})
- Description:
${jobDesc}

Candidate Resume (${resume.label}):
${resumeText || `Skills: ${resume.extractedSkills.map((s) => s.name).join(", ")}; Roles: ${resume.detectedRoles.join(", ")}`}
`;
}

/**
 * Run an optional, evidence-grounded Gemini AI deep analysis on top of the
 * deterministic match result. Degrades gracefully when unconfigured or rate-limited.
 */
export async function runAiDeepAnalysis(params: {
  resume: MatchResumeInput;
  job: MatchJobInput;
  deterministicResult: DeterministicMatchResult;
}): Promise<AiAnalyzerResult> {
  const result = await callGeminiJson({
    prompt: buildGeminiPrompt(params),
    schema: aiDeepAnalysisSchema,
    featureLabel: "Gemini AI deep analysis",
    unconfiguredMessage: "AI deep analysis is not configured in this environment.",
    unavailableMessage:
      "AI deep analysis is temporarily unavailable. Deterministic match remains active.",
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    analysis: result.data,
  };
}
