import type { Prisma, RoadmapItemPriority } from "@prisma/client";
import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { getOrComputeJobMatch } from "@/lib/matching/service";
import { getPrisma } from "@/lib/prisma";
import { resolveCurriculumForSkill } from "@/lib/roadmaps/curriculum-catalog";
import {
  mapRoadmapItemToDto,
  mapRoadmapToDetailDto,
  mapRoadmapToSummaryDto,
  ROADMAP_WITH_RELATIONS_INCLUDE,
} from "@/lib/roadmaps/mapper";
import type {
  RoadmapDetailDto,
  RoadmapItemStatusDto,
  RoadmapResourceDto,
  RoadmapSummaryDto,
  UpdateRoadmapItemStatusResultDto,
} from "@/lib/roadmaps/types";
import { getRelatedSkills, resolveCanonicalSkill } from "@/lib/skills-dictionary";

export const createRoadmapBodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("job"),
    jobId: z.string().trim().min(1, "jobId is required"),
    resumeVersionId: z.string().trim().min(1).optional(),
    regenerate: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("skill"),
    targetSkill: z.string().trim().min(1, "targetSkill is required").max(80),
    resumeVersionId: z.string().trim().min(1).optional(),
    regenerate: z.boolean().optional(),
  }),
]);

export const updateRoadmapItemStatusSchema = z.object({
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "COMPLETED"]),
});

interface PreparedRoadmapItem {
  skillName: string;
  normalizedSkill: string;
  priority: RoadmapItemPriority;
  priorityOrder: number;
  sortOrder: number;
  title: string;
  description: string;
  bridgeFromSkill: string | null;
  suggestedProject: string;
  resources: RoadmapResourceDto[];
  estimatedHours: number;
}

function slugifySkill(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractSkillNamesFromJson(raw: Prisma.JsonValue): string[] {
  if (!Array.isArray(raw)) return [];
  const names: string[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.name === "string"
    ) {
      const canonical = resolveCanonicalSkill(item.name)?.name ?? item.name.trim();
      if (canonical) names.push(canonical);
    }
  }
  return names;
}

export async function assertUserExists(userId: string): Promise<void> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }
}

async function resolveResumeForRoadmap(
  userId: string,
  resumeVersionId?: string,
): Promise<{
  id: string;
  resumeId: string;
  label: string;
  skillNames: string[];
} | null> {
  const prisma = getPrisma();

  if (resumeVersionId) {
    const version = await prisma.resumeVersion.findUnique({
      where: { id: resumeVersionId },
      select: {
        id: true,
        resumeId: true,
        userId: true,
        label: true,
        extractedSkills: true,
      },
    });
    if (!version) {
      throw new NotFoundError("Resume version was not found");
    }
    assertOwnership(version.userId, userId);
    return {
      id: version.id,
      resumeId: version.resumeId,
      label: version.label,
      skillNames: extractSkillNamesFromJson(version.extractedSkills),
    };
  }

  const defaultVersion = await prisma.resumeVersion.findFirst({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      resumeId: true,
      label: true,
      extractedSkills: true,
    },
  });

  if (!defaultVersion) return null;

  return {
    id: defaultVersion.id,
    resumeId: defaultVersion.resumeId,
    label: defaultVersion.label,
    skillNames: extractSkillNamesFromJson(defaultVersion.extractedSkills),
  };
}

/**
 * List all personalized learning roadmaps for `userId`, ordered by `updatedAt DESC`.
 */
export async function listUserRoadmaps(userId: string): Promise<RoadmapSummaryDto[]> {
  await assertUserExists(userId);
  const prisma = getPrisma();

  const rows = await prisma.learningRoadmap.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }],
    include: ROADMAP_WITH_RELATIONS_INCLUDE,
  });

  return rows.map(mapRoadmapToSummaryDto);
}

/**
 * Return a single roadmap with ordered items, enforcing server-side ownership.
 */
export async function getRoadmapById(
  userId: string,
  roadmapId: string,
): Promise<RoadmapDetailDto> {
  const prisma = getPrisma();
  const row = await prisma.learningRoadmap.findUnique({
    where: { id: roadmapId },
    include: ROADMAP_WITH_RELATIONS_INCLUDE,
  });

  if (!row) {
    throw new NotFoundError("Learning roadmap was not found");
  }
  assertOwnership(row.userId, userId);

  return mapRoadmapToDetailDto(row);
}

/**
 * Look up an existing job-specific roadmap id for `(userId, jobId, resumeVersionId)`
 * without creating one (used by the Job Detail match panel).
 */
export async function findExistingJobRoadmapId(params: {
  userId: string;
  jobId: string;
  resumeVersionId?: string | null;
}): Promise<string | null> {
  const prisma = getPrisma();
  const existing = await prisma.learningRoadmap.findFirst({
    where: {
      userId: params.userId,
      jobId: params.jobId,
      resumeVersionId: params.resumeVersionId ?? null,
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });
  return existing?.id ?? null;
}

/**
 * Map existing job roadmap IDs keyed by `resumeVersionId` for a user + job.
 */
export async function findExistingJobRoadmapsByResume(params: {
  userId: string;
  jobId: string;
}): Promise<Record<string, string>> {
  const prisma = getPrisma();
  const rows = await prisma.learningRoadmap.findMany({
    where: {
      userId: params.userId,
      jobId: params.jobId,
      resumeVersionId: { not: null },
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true, resumeVersionId: true },
  });

  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.resumeVersionId && !map[row.resumeVersionId]) {
      map[row.resumeVersionId] = row.id;
    }
  }
  return map;
}

/**
 * Create or return an existing personalized learning roadmap for a target job + resume version.
 * Orders modules P0_REQUIRED -> P1_TRANSFERABLE -> P2_PREFERRED and handles 100%-match roles gracefully.
 */
export async function createOrGetJobRoadmap(
  userId: string,
  input: {
    jobId: string;
    resumeVersionId?: string;
    regenerate?: boolean;
  },
): Promise<RoadmapDetailDto> {
  await assertUserExists(userId);
  const prisma = getPrisma();

  const resolvedResume = await resolveResumeForRoadmap(userId, input.resumeVersionId);
  if (!resolvedResume) {
    throw new BadRequestError(
      "Upload a resume first to generate a personalized job learning roadmap.",
    );
  }

  const existing = await prisma.learningRoadmap.findFirst({
    where: {
      userId,
      jobId: input.jobId,
      resumeVersionId: resolvedResume.id,
    },
    orderBy: { updatedAt: "desc" },
    include: ROADMAP_WITH_RELATIONS_INCLUDE,
  });

  if (existing && !input.regenerate) {
    return mapRoadmapToDetailDto(existing);
  }

  const [matchResponse, job] = await Promise.all([
    getOrComputeJobMatch({
      sessionUserId: userId,
      jobId: input.jobId,
      resumeVersionId: resolvedResume.id,
    }),
    prisma.job.findUnique({
      where: { id: input.jobId },
      select: {
        id: true,
        title: true,
        company: { select: { name: true } },
      },
    }),
  ]);

  if (!job) {
    throw new NotFoundError(`Job '${input.jobId}' was not found`);
  }

  const { match } = matchResponse;
  const seenSkills = new Set<string>();
  const preparedItems: PreparedRoadmapItem[] = [];

  const pushItem = (
    rawSkill: string,
    priority: RoadmapItemPriority,
    bridgeFromSkill: string | null,
  ) => {
    const canonical = resolveCanonicalSkill(rawSkill)?.name ?? rawSkill.trim();
    if (!canonical || seenSkills.has(canonical)) return;
    seenSkills.add(canonical);

    const curriculum = resolveCurriculumForSkill(canonical, {
      bridgeFromSkill,
      resumeSkillNames: bridgeFromSkill ? undefined : resolvedResume.skillNames,
    });

    const sortOrder = preparedItems.length;
    preparedItems.push({
      skillName: curriculum.skillName,
      normalizedSkill: slugifySkill(curriculum.skillName) || `skill-${sortOrder}`,
      priority,
      priorityOrder: sortOrder,
      sortOrder,
      title: curriculum.title,
      description: curriculum.description,
      bridgeFromSkill: curriculum.bridgeFromSkill,
      suggestedProject: curriculum.suggestedProject,
      resources: curriculum.resources,
      estimatedHours: curriculum.estimatedHours,
    });
  };

  for (const skill of match.missingRequiredSkills) {
    pushItem(skill, "P0_REQUIRED", null);
  }

  for (const partial of match.partialSkills) {
    pushItem(partial.jobSkill, "P1_TRANSFERABLE", partial.resumeSkill);
  }

  for (const skill of match.missingPreferredSkills) {
    pushItem(skill, "P2_PREFERRED", null);
  }

  if (preparedItems.length === 0) {
    const matchedPreview = match.matchedSkills.slice(0, 4).join(", ");
    preparedItems.push({
      skillName: "Interview Preparation",
      normalizedSkill: "interview-preparation",
      priority: "P0_REQUIRED",
      priorityOrder: 0,
      sortOrder: 0,
      title: `Architecture Deep-Dive & Interview Prep for ${job.title}`,
      description: `Your resume already covers 100% of the listed technical skills (${
        matchedPreview || "core stack"
      }). Focus on production trade-offs, system design walkthroughs, and concise STAR stories tailored to ${job.company.name}.`,
      bridgeFromSkill: null,
      suggestedProject: `Prepare a 15-minute architecture walkthrough of your strongest ${
        match.matchedSkills[0] ?? "engineering"
      } project covering scaling bottlenecks, testing strategy, and incident trade-offs.`,
      resources: [
        {
          title: "System Design Primer",
          url: "https://github.com/donnemartin/system-design-primer",
          type: "guide",
        },
        {
          title: "Tech Interview Handbook",
          url: "https://www.techinterviewhandbook.org/",
          type: "docs",
        },
      ],
      estimatedHours: 6,
    });
  }

  const totalEstimatedHours = preparedItems.reduce((sum, item) => sum + item.estimatedHours, 0);
  const p0Count = preparedItems.filter((i) => i.priority === "P0_REQUIRED").length;
  const p1Count = preparedItems.filter((i) => i.priority === "P1_TRANSFERABLE").length;
  const p2Count = preparedItems.filter((i) => i.priority === "P2_PREFERRED").length;

  const summaryParts: string[] = [];
  if (p0Count > 0) summaryParts.push(`${p0Count} required`);
  if (p1Count > 0) summaryParts.push(`${p1Count} bridge`);
  if (p2Count > 0) summaryParts.push(`${p2Count} preferred`);

  const summary =
    preparedItems[0]?.skillName === "Interview Preparation"
      ? `100% skill coverage for ${job.title} at ${job.company.name} — focused interview and system design prep.`
      : `Prioritized ${preparedItems.length}-step plan (${summaryParts.join(", ")}) to raise your ${match.overallScore}% match for ${job.title} at ${job.company.name}.`;

  const created = await prisma.$transaction(async (tx) => {
    if (existing && input.regenerate) {
      await tx.learningRoadmap.delete({ where: { id: existing.id } });
    }

    return tx.learningRoadmap.create({
      data: {
        userId,
        resumeId: resolvedResume.resumeId,
        resumeVersionId: resolvedResume.id,
        jobId: job.id,
        targetSkill: null,
        title: `${job.title} — ${job.company.name}`,
        targetRole: job.title,
        summary,
        totalEstimatedHours,
        completionPercent: 0,
        status: "ACTIVE",
        items: {
          create: preparedItems.map((item) => ({
            userId,
            skillName: item.skillName,
            normalizedSkill: item.normalizedSkill,
            priority: item.priority,
            priorityOrder: item.priorityOrder,
            sortOrder: item.sortOrder,
            title: item.title,
            description: item.description,
            bridgeFromSkill: item.bridgeFromSkill,
            suggestedProject: item.suggestedProject,
            resourcesJson: item.resources as unknown as Prisma.InputJsonValue,
            estimatedHours: item.estimatedHours,
            resourceTitle: item.resources[0]?.title ?? null,
            resourceUrl: item.resources[0]?.url ?? null,
            rationale: item.description,
            status: "NOT_STARTED",
          })),
        },
      },
      include: ROADMAP_WITH_RELATIONS_INCLUDE,
    });
  });

  return mapRoadmapToDetailDto(created);
}

/**
 * Create or return an existing skill-focused roadmap triggered from the Skill ROI Calculator.
 * Automatically checks the user's resume for transferable skills to add a bridge module + project milestone.
 */
export async function createOrGetSkillRoadmap(
  userId: string,
  input: {
    targetSkill: string;
    resumeVersionId?: string;
    regenerate?: boolean;
  },
): Promise<RoadmapDetailDto> {
  await assertUserExists(userId);
  const prisma = getPrisma();

  const rawTrimmed = input.targetSkill.trim();
  if (!rawTrimmed) {
    throw new BadRequestError("targetSkill is required");
  }
  const canonicalSkill = resolveCanonicalSkill(rawTrimmed)?.name ?? rawTrimmed;

  const resolvedResume = await resolveResumeForRoadmap(userId, input.resumeVersionId);
  const resumeVersionId = resolvedResume?.id ?? null;

  const existing = await prisma.learningRoadmap.findFirst({
    where: {
      userId,
      jobId: null,
      targetSkill: canonicalSkill,
      resumeVersionId,
    },
    orderBy: { updatedAt: "desc" },
    include: ROADMAP_WITH_RELATIONS_INCLUDE,
  });

  if (existing && !input.regenerate) {
    return mapRoadmapToDetailDto(existing);
  }

  const resumeSkillSet = new Set(resolvedResume?.skillNames ?? []);
  const relatedCandidates = getRelatedSkills(canonicalSkill);
  const bridgeFromSkill = relatedCandidates.find((rel) => resumeSkillSet.has(rel)) ?? null;

  const coreModule = resolveCurriculumForSkill(canonicalSkill, {
    bridgeFromSkill,
  });

  const slug = slugifySkill(canonicalSkill) || "skill";
  const capstoneHours = Math.max(4, Math.min(8, Math.round(coreModule.estimatedHours * 0.6)));

  const items: PreparedRoadmapItem[] = [
    {
      skillName: canonicalSkill,
      normalizedSkill: `${slug}-core`,
      priority: bridgeFromSkill ? "P1_TRANSFERABLE" : "P0_REQUIRED",
      priorityOrder: 0,
      sortOrder: 0,
      title: coreModule.title,
      description: coreModule.description,
      bridgeFromSkill,
      suggestedProject: coreModule.suggestedProject,
      resources: coreModule.resources,
      estimatedHours: coreModule.estimatedHours,
    },
    {
      skillName: canonicalSkill,
      normalizedSkill: `${slug}-capstone`,
      priority: "P0_REQUIRED",
      priorityOrder: 1,
      sortOrder: 1,
      title: `${canonicalSkill} Production Capstone & Portfolio Proof`,
      description: `Consolidate ${canonicalSkill} by shipping an end-to-end, tested mini-project you can link on your resume and discuss in technical interviews.`,
      bridgeFromSkill: null,
      suggestedProject: `${coreModule.suggestedProject} Add automated tests, a concise README architecture diagram, and measurable performance or reliability checks.`,
      resources: coreModule.resources.slice(0, 2),
      estimatedHours: capstoneHours,
    },
  ];

  const totalEstimatedHours = items.reduce((sum, item) => sum + item.estimatedHours, 0);
  const summary = bridgeFromSkill
    ? `Accelerated ${canonicalSkill} mastery plan bridging from your existing ${bridgeFromSkill} experience.`
    : `Focused ${canonicalSkill} mastery plan covering core foundations and a portfolio-ready capstone.`;

  const created = await prisma.$transaction(async (tx) => {
    if (existing && input.regenerate) {
      await tx.learningRoadmap.delete({ where: { id: existing.id } });
    }

    return tx.learningRoadmap.create({
      data: {
        userId,
        resumeId: resolvedResume?.resumeId ?? null,
        resumeVersionId,
        jobId: null,
        targetSkill: canonicalSkill,
        title: bridgeFromSkill
          ? `${canonicalSkill} Mastery (Bridge from ${bridgeFromSkill})`
          : `${canonicalSkill} Skill Mastery Plan`,
        targetRole: canonicalSkill,
        summary,
        totalEstimatedHours,
        completionPercent: 0,
        status: "ACTIVE",
        items: {
          create: items.map((item) => ({
            userId,
            skillName: item.skillName,
            normalizedSkill: item.normalizedSkill,
            priority: item.priority,
            priorityOrder: item.priorityOrder,
            sortOrder: item.sortOrder,
            title: item.title,
            description: item.description,
            bridgeFromSkill: item.bridgeFromSkill,
            suggestedProject: item.suggestedProject,
            resourcesJson: item.resources as unknown as Prisma.InputJsonValue,
            estimatedHours: item.estimatedHours,
            resourceTitle: item.resources[0]?.title ?? null,
            resourceUrl: item.resources[0]?.url ?? null,
            rationale: item.description,
            status: "NOT_STARTED",
          })),
        },
      },
      include: ROADMAP_WITH_RELATIONS_INCLUDE,
    });
  });

  return mapRoadmapToDetailDto(created);
}

/**
 * Atomically update a roadmap item's status (`completedAt` set/cleared) and
 * recalculate `LearningRoadmap.completionPercent` inside `prisma.$transaction()`.
 */
export async function updateRoadmapItemStatus(
  userId: string,
  roadmapId: string,
  itemId: string,
  status: RoadmapItemStatusDto,
): Promise<UpdateRoadmapItemStatusResultDto> {
  const prisma = getPrisma();

  return prisma.$transaction(async (tx) => {
    const roadmap = await tx.learningRoadmap.findUnique({
      where: { id: roadmapId },
      select: { id: true, userId: true },
    });

    if (!roadmap) {
      throw new NotFoundError("Learning roadmap was not found");
    }
    assertOwnership(roadmap.userId, userId);

    const existingItem = await tx.learningRoadmapItem.findUnique({
      where: { id: itemId },
    });

    if (!existingItem || existingItem.roadmapId !== roadmapId) {
      throw new NotFoundError("Roadmap item was not found");
    }

    const updatedItem = await tx.learningRoadmapItem.update({
      where: { id: itemId },
      data: {
        status,
        completedAt: status === "COMPLETED" ? new Date() : null,
      },
    });

    const allItems = await tx.learningRoadmapItem.findMany({
      where: { roadmapId },
      select: { status: true, estimatedHours: true },
    });

    const totalItems = allItems.length;
    const completedItems = allItems.filter((item) => item.status === "COMPLETED").length;
    const completionPercent =
      totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
    const remainingEstimatedHours = allItems
      .filter((item) => item.status !== "COMPLETED")
      .reduce((sum, item) => sum + item.estimatedHours, 0);

    await tx.learningRoadmap.update({
      where: { id: roadmapId },
      data: {
        completionPercent,
        status: completionPercent === 100 ? "COMPLETED" : "ACTIVE",
      },
    });

    return {
      item: mapRoadmapItemToDto(updatedItem),
      completionPercent,
      completedItems,
      totalItems,
      remainingEstimatedHours,
    };
  });
}

/**
 * Delete a learning roadmap and cascade-delete all of its items.
 */
export async function deleteRoadmap(
  userId: string,
  roadmapId: string,
): Promise<{ deleted: true }> {
  const prisma = getPrisma();
  const existing = await prisma.learningRoadmap.findUnique({
    where: { id: roadmapId },
    select: { id: true, userId: true },
  });

  if (!existing) {
    throw new NotFoundError("Learning roadmap was not found");
  }
  assertOwnership(existing.userId, userId);

  await prisma.learningRoadmap.delete({
    where: { id: roadmapId },
  });

  return { deleted: true };
}
