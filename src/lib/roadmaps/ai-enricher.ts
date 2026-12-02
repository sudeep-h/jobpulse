import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { getGeminiEnv, isGeminiConfigured } from "@/lib/env";
import {
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";
import {
  mapRoadmapToDetailDto,
  ROADMAP_WITH_RELATIONS_INCLUDE,
} from "@/lib/roadmaps/mapper";
import type { RoadmapDetailDto } from "@/lib/roadmaps/types";

const GEMINI_TIMEOUT_MS = 15000;
const MAX_JOB_DESC_CHARS = 5000;
const MAX_RESUME_CHARS = 5000;

export const roadmapAiEnrichmentSchema = z.object({
  summary: z.string().trim().min(1).max(600).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().trim().min(1),
        description: z.string().trim().min(1).max(700),
        suggestedProject: z.string().trim().min(1).max(700),
      }),
    )
    .min(1),
});

export type RoadmapAiEnrichmentPayload = z.infer<typeof roadmapAiEnrichmentSchema>;

export type RoadmapAiTailorResult =
  | { ok: true; payload: RoadmapAiEnrichmentPayload }
  | {
      ok: false;
      code: "UNCONFIGURED" | "RATE_LIMITED" | "TIMEOUT" | "UPSTREAM_ERROR";
      message: string;
    };

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function buildTailoringPrompt(params: {
  roadmapTitle: string;
  targetRole: string;
  targetSkill: string | null;
  jobContext: {
    title: string;
    companyName: string;
    descriptionText: string;
  } | null;
  resumeContext: {
    label: string;
    skills: string[];
    detectedRoles: string[];
    extractedText: string | null;
  } | null;
  items: Array<{
    id: string;
    skillName: string;
    priority: string;
    bridgeFromSkill: string | null;
    title: string;
    description: string;
    suggestedProject: string;
  }>;
}): string {
  const itemLines = params.items
    .map(
      (item) =>
        `- itemId: "${item.id}", skill: "${item.skillName}", priority: "${item.priority}", bridgeFrom: ${
          item.bridgeFromSkill ? `"${item.bridgeFromSkill}"` : "null"
        }, currentTitle: "${item.title}", currentDescription: "${item.description}", currentProject: "${item.suggestedProject}"`,
    )
    .join("\n");

  const jobSection = params.jobContext
    ? `Target Role: ${params.jobContext.title} at ${params.jobContext.companyName}\nJob Description Excerpt:\n${params.jobContext.descriptionText.slice(0, MAX_JOB_DESC_CHARS)}`
    : `Target Focus: ${params.targetSkill ?? params.targetRole}`;

  const resumeSection = params.resumeContext
    ? `Candidate Background (${params.resumeContext.label}):\n- Known Skills: ${
        params.resumeContext.skills.join(", ") || "Not specified"
      }\n- Detected Roles: ${
        params.resumeContext.detectedRoles.join(", ") || "Not specified"
      }\n- Resume Excerpt:\n${(params.resumeContext.extractedText ?? "").slice(0, MAX_RESUME_CHARS)}`
    : "Candidate Background: Not provided.";

  return `You are a practical staff software engineer tailoring an existing learning roadmap to a candidate's background and target role.
Return ONLY valid JSON matching this exact schema:
{
  "summary": "1-2 sentence tailored study strategy",
  "items": [
    {
      "itemId": "exact itemId from input",
      "description": "tailored 2-3 sentence study focus referencing the role domain and any bridge skill",
      "suggestedProject": "concrete hands-on mini-project tailored to the target role domain"
    }
  ]
}

Rules:
- Preserve every itemId from the input list; do not invent or drop items.
- Do not fabricate fake resume experience, credentials, or employers.
- Keep projects realistic, self-contained, and achievable within the module's scope.

Roadmap: ${params.roadmapTitle}
${jobSection}

${resumeSection}

Modules to tailor:
${itemLines}
`;
}

/**
 * Call Gemini (`gemini-3.5-flash-lite` by default) with a 15s timeout and strict Zod validation
 * to tailor roadmap descriptions and mini-projects. Never throws on upstream failure.
 */
export async function runRoadmapAiTailoring(params: {
  roadmapTitle: string;
  targetRole: string;
  targetSkill: string | null;
  jobContext: {
    title: string;
    companyName: string;
    descriptionText: string;
  } | null;
  resumeContext: {
    label: string;
    skills: string[];
    detectedRoles: string[];
    extractedText: string | null;
  } | null;
  items: Array<{
    id: string;
    skillName: string;
    priority: string;
    bridgeFromSkill: string | null;
    title: string;
    description: string;
    suggestedProject: string;
  }>;
}): Promise<RoadmapAiTailorResult> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      code: "UNCONFIGURED",
      message: "Gemini AI tailoring is not configured in this environment.",
    };
  }

  const { GEMINI_API_KEY, GEMINI_MODEL } = getGeminiEnv();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_MODEL,
  )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const prompt = buildTailoringPrompt(params);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });

    if (response.status === 429) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: "AI tailoring provider is temporarily rate-limited. Please try again shortly.",
      };
    }

    if (!response.ok) {
      logger.warn("Gemini roadmap tailoring returned non-OK status", {
        status: response.status,
        model: GEMINI_MODEL,
      });
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "AI tailoring is temporarily unavailable. Your deterministic study plan remains active.",
      };
    }

    const body = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "AI tailoring returned an empty response.",
      };
    }

    const parsedJson = JSON.parse(stripJsonCodeFence(rawText)) as unknown;
    const validated = roadmapAiEnrichmentSchema.safeParse(parsedJson);
    if (!validated.success) {
      logger.warn("Gemini roadmap tailoring failed Zod validation", {
        issues: validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      });
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "AI tailoring output could not be validated.",
      };
    }

    return {
      ok: true,
      payload: validated.data,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return {
        ok: false,
        code: "TIMEOUT",
        message: "AI tailoring timed out. Please try again in a moment.",
      };
    }

    logger.warn("Gemini roadmap tailoring request failed", { err: error });
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "Unable to reach AI tailoring service right now.",
    };
  }
}

function extractSkillNames(raw: Prisma.JsonValue): string[] {
  if (!Array.isArray(raw)) return [];
  const names: string[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.name === "string"
    ) {
      names.push(item.name);
    }
  }
  return names;
}

/**
 * Optionally tailor an existing roadmap with Gemini (`gemini-3.5-flash-lite`).
 * Cached via `aiEnrichedAt`: never re-runs if already enriched.
 */
export async function enrichRoadmapWithAi(
  userId: string,
  roadmapId: string,
): Promise<RoadmapDetailDto> {
  const prisma = getPrisma();

  const existing = await prisma.learningRoadmap.findUnique({
    where: { id: roadmapId },
    include: ROADMAP_WITH_RELATIONS_INCLUDE,
  });

  if (!existing) {
    throw new NotFoundError("Learning roadmap was not found");
  }
  assertOwnership(existing.userId, userId);

  if (existing.aiEnrichedAt) {
    return mapRoadmapToDetailDto(existing);
  }

  if (!isGeminiConfigured()) {
    throw new ServiceUnavailableError(
      "AI tailoring is not configured in this environment. Deterministic study plan remains active.",
    );
  }

  const [jobRow, resumeRow] = await Promise.all([
    existing.jobId
      ? prisma.job.findUnique({
          where: { id: existing.jobId },
          select: {
            title: true,
            descriptionText: true,
            company: { select: { name: true } },
          },
        })
      : Promise.resolve(null),
    existing.resumeVersionId
      ? prisma.resumeVersion.findUnique({
          where: { id: existing.resumeVersionId },
          select: {
            label: true,
            extractedSkills: true,
            detectedRoles: true,
            extractedText: true,
          },
        })
      : Promise.resolve(null),
  ]);

  const aiResult = await runRoadmapAiTailoring({
    roadmapTitle: existing.title,
    targetRole: existing.targetRole,
    targetSkill: existing.targetSkill ?? null,
    jobContext: jobRow
      ? {
          title: jobRow.title,
          companyName: jobRow.company.name,
          descriptionText: jobRow.descriptionText,
        }
      : null,
    resumeContext: resumeRow
      ? {
          label: resumeRow.label,
          skills: extractSkillNames(resumeRow.extractedSkills),
          detectedRoles: resumeRow.detectedRoles,
          extractedText: resumeRow.extractedText,
        }
      : null,
    items: existing.items.map((item) => ({
      id: item.id,
      skillName: item.skillName,
      priority: String(item.priority),
      bridgeFromSkill: item.bridgeFromSkill ?? null,
      title: item.title || item.skillName,
      description: item.description || item.rationale || "",
      suggestedProject: item.suggestedProject || "",
    })),
  });

  if (!aiResult.ok) {
    if (aiResult.code === "RATE_LIMITED") {
      throw new RateLimitError(aiResult.message);
    }
    throw new ServiceUnavailableError(aiResult.message);
  }

  const validItemIds = new Set(existing.items.map((i) => i.id));
  const itemUpdates = aiResult.payload.items.filter((u) => validItemIds.has(u.itemId));
  const enrichedAt = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    for (const itemUpdate of itemUpdates) {
      await tx.learningRoadmapItem.update({
        where: { id: itemUpdate.itemId },
        data: {
          description: itemUpdate.description,
          suggestedProject: itemUpdate.suggestedProject,
        },
      });
    }

    return tx.learningRoadmap.update({
      where: { id: roadmapId },
      data: {
        aiEnrichedAt: enrichedAt,
        ...(aiResult.payload.summary ? { summary: aiResult.payload.summary } : {}),
      },
      include: ROADMAP_WITH_RELATIONS_INCLUDE,
    });
  });

  return mapRoadmapToDetailDto(updated);
}
