import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { isGeminiConfigured } from "@/lib/env";
import { NotFoundError, RateLimitError } from "@/lib/errors";
import { callGeminiJson } from "@/lib/gemini";
import {
  DAILY_AI_ANALYSIS_LIMIT,
  getDailyAiQuota,
  getOrComputeJobMatch,
  loadJobForMatch,
  resolveUserResume,
  toMatchResumeInput,
} from "@/lib/matching/service";
import type {
  ApplyKitResponseDto,
  ApplyReadyKitDto,
  DeterministicMatchResult,
  MatchJobInput,
  MatchResumeInput,
} from "@/lib/matching/types";
import { getPrisma } from "@/lib/prisma";

const MAX_RESUME_CHARS = 8000;
const MAX_JOB_DESC_CHARS = 6000;

export const applyKitRequestSchema = z.object({
  resumeVersionId: z.string().trim().min(1).optional(),
  noticePeriod: z.string().trim().max(80).optional(),
  regenerate: z.boolean().optional(),
});

export const applyKitSchema = z.object({
  bulletDiffs: z
    .array(
      z.object({
        originalBullet: z.string().trim().min(1).max(320),
        suggestedBullet: z.string().trim().min(1).max(360),
        targetSkill: z.string().trim().min(1).max(80),
        rationale: z.string().trim().min(1).max(280),
      }),
    )
    .min(1)
    .max(3),
  referralDm: z.object({
    subject: z.string().trim().min(1).max(160),
    message: z.string().trim().min(1).max(1200),
  }),
  recruiterPitch: z.string().trim().min(1).max(600),
  checklist: z.array(z.string().trim().min(1).max(240)).min(2).max(5),
});

function parseCachedApplyKitJson(raw: Prisma.JsonValue | null): ApplyReadyKitDto | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const parsed = applyKitSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Deterministic pre-submit checklist built solely from the verified match breakdown.
 * Always returned even when Gemini AI is unconfigured or unavailable.
 */
export function buildDeterministicApplyChecklist(params: {
  match: DeterministicMatchResult;
  jobTitle: string;
  companyName?: string;
}): string[] {
  const { match, jobTitle, companyName } = params;
  const items: string[] = [];

  if (match.matchedSkills.length > 0) {
    items.push(
      `Feature your verified ${match.matchedSkills.slice(0, 3).join(", ")} projects near the top of your resume for ${jobTitle}.`,
    );
  } else {
    items.push(
      `Highlight core engineering ownership and architecture impact aligned with ${jobTitle}.`,
    );
  }

  if (match.partialSkills.length > 0) {
    const pair = match.partialSkills[0];
    items.push(
      `Explicitly connect your ${pair.resumeSkill} experience to ${pair.jobSkill} in your summary or project bullets.`,
    );
  }

  if (match.missingRequiredSkills.length > 0) {
    items.push(
      `Prepare concise talking points or recent hands-on proof for ${match.missingRequiredSkills
        .slice(0, 2)
        .join(" and ")}.`,
    );
  }

  items.push(
    `Verify ${
      companyName ? `${companyName} ` : ""
    }location/work-mode alignment and mention your notice period clearly before submitting.`,
  );

  return items.slice(0, 4);
}

function buildApplyKitPrompt(params: {
  resume: MatchResumeInput;
  job: MatchJobInput;
  match: DeterministicMatchResult;
  noticePeriod?: string;
}): string {
  const { resume, job, match, noticePeriod } = params;
  const resumeText = (resume.parsedText ?? "").slice(0, MAX_RESUME_CHARS);
  const jobDesc = (job.descriptionText ?? "").slice(0, MAX_JOB_DESC_CHARS);
  const topStrengths = match.matchedSkills.slice(0, 2).join(", ") || "software engineering";

  return `You are an honest, evidence-grounded career editor helping a software engineer tailor an application without fabricating anything.
Return ONLY valid JSON matching this exact schema:
{
  "bulletDiffs": [
    {
      "originalBullet": "exact bullet or phrase quoted from the candidate resume",
      "suggestedBullet": "tighter, role-aligned phrasing using only facts present in the resume",
      "targetSkill": "skill or theme emphasized for the job",
      "rationale": "1 sentence explaining why this framing helps"
    }
  ],
  "referralDm": {
    "subject": "short referral or LinkedIn outreach subject",
    "message": "4-5 line crisp outreach message referencing company, exact role title, top 2 verified strengths, and notice period if given"
  },
  "recruiterPitch": "concise 2-sentence ATS cover note ready for Additional Information fields",
  "checklist": ["3-4 pre-submit checks tailored to missing or partial skills"]
}

Strict honesty rules:
- Provide 2-3 bulletDiffs. Every "originalBullet" MUST quote a real bullet or phrase from the candidate resume text below.
- NEVER invent skills, metrics, percentages, employers, titles, or years not present in the resume text.
- "referralDm.message" must mention "${job.companyName ?? "the company"}", "${job.title}", and verified strengths (${topStrengths})${
    noticePeriod?.trim() ? `, plus notice period "${noticePeriod.trim()}"` : ""
  }.

Deterministic Match Summary (${match.overallScore}/100):
- Matched Skills: ${match.matchedSkills.join(", ") || "None"}
- Transferable Skills: ${
    match.partialSkills.map((p) => `${p.resumeSkill} -> ${p.jobSkill}`).join(", ") || "None"
  }
- Missing Required Skills: ${match.missingRequiredSkills.join(", ") || "None"}
- Missing Preferred Skills: ${match.missingPreferredSkills.join(", ") || "None"}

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
 * Retrieve any cached Apply-Ready Kit for `(resumeVersionId, jobId)` without spending AI quota.
 */
export async function getCachedApplyKit(
  userId: string,
  params: {
    jobId: string;
    resumeVersionId?: string;
  },
): Promise<ApplyKitResponseDto> {
  const baseline = await getOrComputeJobMatch({
    sessionUserId: userId,
    jobId: params.jobId,
    resumeVersionId: params.resumeVersionId,
  });

  const prisma = getPrisma();
  const [matchRow, jobInput] = await Promise.all([
    prisma.resumeJobMatch.findUnique({
      where: {
        resumeVersionId_jobId: {
          resumeVersionId: baseline.resume.id,
          jobId: params.jobId,
        },
      },
      select: {
        applyKitJson: true,
        applyKitGeneratedAt: true,
      },
    }),
    loadJobForMatch(params.jobId),
  ]);

  const cachedKit = matchRow ? parseCachedApplyKitJson(matchRow.applyKitJson) : null;
  const fallbackChecklist = buildDeterministicApplyChecklist({
    match: baseline.match,
    jobTitle: jobInput.title,
    companyName: jobInput.companyName,
  });

  return {
    resume: baseline.resume,
    kit: cachedKit,
    fallbackChecklist,
    generatedAt: cachedKit && matchRow?.applyKitGeneratedAt
      ? matchRow.applyKitGeneratedAt.toISOString()
      : null,
    aiQuota: baseline.aiQuota,
    aiConfigured: isGeminiConfigured(),
  };
}

/**
 * Return cached Apply-Ready Kit for `(resumeVersionId, jobId)`, or generate one via
 * `callGeminiJson` (enforcing the shared 10/day UTC cap) and cache it on `ResumeJobMatch`.
 * Degrades gracefully with a deterministic fallback checklist when Gemini is unconfigured,
 * upstream rate-limited, or times out.
 */
export async function generateOrGetApplyKit(
  userId: string,
  params: {
    jobId: string;
    resumeVersionId?: string;
    noticePeriod?: string;
    regenerate?: boolean;
  },
): Promise<ApplyKitResponseDto> {
  const baseline = await getOrComputeJobMatch({
    sessionUserId: userId,
    jobId: params.jobId,
    resumeVersionId: params.resumeVersionId,
  });

  const prisma = getPrisma();
  const [matchRow, jobInput] = await Promise.all([
    prisma.resumeJobMatch.findUnique({
      where: {
        resumeVersionId_jobId: {
          resumeVersionId: baseline.resume.id,
          jobId: params.jobId,
        },
      },
      select: {
        applyKitJson: true,
        applyKitGeneratedAt: true,
      },
    }),
    loadJobForMatch(params.jobId),
  ]);

  const fallbackChecklist = buildDeterministicApplyChecklist({
    match: baseline.match,
    jobTitle: jobInput.title,
    companyName: jobInput.companyName,
  });

  const cachedKit = matchRow ? parseCachedApplyKitJson(matchRow.applyKitJson) : null;
  if (cachedKit && !params.regenerate) {
    return {
      resume: baseline.resume,
      kit: cachedKit,
      fallbackChecklist,
      generatedAt: matchRow?.applyKitGeneratedAt?.toISOString() ?? null,
      aiQuota: baseline.aiQuota,
      aiConfigured: isGeminiConfigured(),
    };
  }

  if (!isGeminiConfigured()) {
    return {
      resume: baseline.resume,
      kit: null,
      fallbackChecklist,
      generatedAt: null,
      aiQuota: baseline.aiQuota,
      aiConfigured: false,
      notice:
        "Gemini AI is not configured in this environment. Use the deterministic pre-submit checklist below.",
    };
  }

  const latestQuota = await getDailyAiQuota(userId);
  if (latestQuota.used >= latestQuota.limit) {
    throw new RateLimitError(
      `Daily limit of ${DAILY_AI_ANALYSIS_LIMIT} AI generations reached. Cached Apply-Ready Kits remain available.`,
    );
  }

  const resumeRecord = await resolveUserResume(userId, baseline.resume.id);
  if (!resumeRecord) {
    throw new NotFoundError("Resume version was not found");
  }

  const aiResult = await callGeminiJson({
    prompt: buildApplyKitPrompt({
      resume: toMatchResumeInput(resumeRecord),
      job: jobInput,
      match: baseline.match,
      noticePeriod: params.noticePeriod,
    }),
    schema: applyKitSchema,
    featureLabel: "Gemini Apply-Ready Kit",
    unconfiguredMessage:
      "Gemini AI is not configured in this environment. Use the deterministic pre-submit checklist below.",
    unavailableMessage:
      "AI Apply-Ready Kit is temporarily unavailable. Use the deterministic pre-submit checklist below.",
  });

  if (!aiResult.ok) {
    return {
      resume: baseline.resume,
      kit: null,
      fallbackChecklist,
      generatedAt: null,
      aiQuota: latestQuota,
      aiConfigured: isGeminiConfigured(),
      notice: aiResult.message,
    };
  }

  const generatedAt = new Date();
  await prisma.resumeJobMatch.update({
    where: {
      resumeVersionId_jobId: {
        resumeVersionId: baseline.resume.id,
        jobId: params.jobId,
      },
    },
    data: {
      applyKitJson: aiResult.data as unknown as Prisma.InputJsonValue,
      applyKitGeneratedAt: generatedAt,
    },
  });

  const updatedUsed = Math.min(DAILY_AI_ANALYSIS_LIMIT, latestQuota.used + 1);
  return {
    resume: baseline.resume,
    kit: aiResult.data,
    fallbackChecklist,
    generatedAt: generatedAt.toISOString(),
    aiQuota: {
      used: updatedUsed,
      limit: DAILY_AI_ANALYSIS_LIMIT,
      remaining: Math.max(0, DAILY_AI_ANALYSIS_LIMIT - updatedUsed),
    },
    aiConfigured: true,
  };
}
