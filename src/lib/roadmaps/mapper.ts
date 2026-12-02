import type { Prisma } from "@prisma/client";
import { isGeminiConfigured } from "@/lib/env";
import type {
  RoadmapDetailDto,
  RoadmapItemDto,
  RoadmapItemStatusDto,
  RoadmapPriority,
  RoadmapResourceDto,
  RoadmapSummaryDto,
} from "@/lib/roadmaps/types";

export const ROADMAP_WITH_RELATIONS_INCLUDE = {
  job: {
    select: {
      id: true,
      title: true,
      locationRaw: true,
      workMode: true,
      company: {
        select: {
          name: true,
          slug: true,
        },
      },
    },
  },
  resumeVersion: {
    select: {
      id: true,
      label: true,
    },
  },
  items: {
    orderBy: [{ sortOrder: "asc" as const }, { priorityOrder: "asc" as const }],
  },
} satisfies Prisma.LearningRoadmapInclude;

export type RoadmapWithRelations = Prisma.LearningRoadmapGetPayload<{
  include: typeof ROADMAP_WITH_RELATIONS_INCLUDE;
}>;

export type RoadmapItemRow = RoadmapWithRelations["items"][number];

const VALID_RESOURCE_TYPES = new Set(["docs", "guide", "practice"]);

export function parseRoadmapResourcesJson(raw: Prisma.JsonValue): RoadmapResourceDto[] {
  if (!Array.isArray(raw)) return [];
  const result: RoadmapResourceDto[] = [];
  for (const entry of raw) {
    if (
      entry &&
      typeof entry === "object" &&
      !Array.isArray(entry) &&
      typeof entry.title === "string" &&
      typeof entry.url === "string" &&
      typeof entry.type === "string" &&
      VALID_RESOURCE_TYPES.has(entry.type)
    ) {
      result.push({
        title: entry.title,
        url: entry.url,
        type: entry.type as RoadmapResourceDto["type"],
      });
    }
  }
  return result;
}

function normalizeItemStatus(status: string): RoadmapItemStatusDto {
  if (status === "COMPLETED") return "COMPLETED";
  if (status === "IN_PROGRESS") return "IN_PROGRESS";
  return "NOT_STARTED";
}

function normalizeItemPriority(priority: string): RoadmapPriority {
  if (priority === "P1_TRANSFERABLE") return "P1_TRANSFERABLE";
  if (priority === "P2_PREFERRED") return "P2_PREFERRED";
  return "P0_REQUIRED";
}

export function mapRoadmapItemToDto(item: RoadmapItemRow): RoadmapItemDto {
  return {
    id: item.id,
    roadmapId: item.roadmapId,
    skillName: item.skillName,
    priority: normalizeItemPriority(String(item.priority)),
    title: item.title || item.skillName,
    description: item.description || item.rationale || "",
    bridgeFromSkill: item.bridgeFromSkill ?? null,
    suggestedProject: item.suggestedProject || "",
    resources: parseRoadmapResourcesJson(item.resourcesJson),
    estimatedHours: item.estimatedHours,
    status: normalizeItemStatus(String(item.status)),
    sortOrder: item.sortOrder,
    completedAt: item.completedAt ? item.completedAt.toISOString() : null,
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function mapRoadmapToSummaryDto(row: RoadmapWithRelations): RoadmapSummaryDto {
  const totalItems = row.items.length;
  const completedItems = row.items.filter((item) => item.status === "COMPLETED").length;
  const remainingEstimatedHours = row.items
    .filter((item) => item.status !== "COMPLETED")
    .reduce((sum, item) => sum + item.estimatedHours, 0);

  return {
    id: row.id,
    jobId: row.jobId ?? null,
    resumeVersionId: row.resumeVersionId ?? null,
    resumeLabel: row.resumeVersion?.label ?? null,
    targetSkill: row.targetSkill ?? null,
    title: row.title,
    summary: row.summary,
    totalEstimatedHours: row.totalEstimatedHours,
    remainingEstimatedHours,
    completionPercent: row.completionPercent,
    totalItems,
    completedItems,
    aiEnrichedAt: row.aiEnrichedAt ? row.aiEnrichedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    job: row.job
      ? {
          id: row.job.id,
          title: row.job.title,
          companyName: row.job.company.name,
          companySlug: row.job.company.slug,
          locationRaw: row.job.locationRaw,
          workMode: String(row.job.workMode),
        }
      : null,
  };
}

export function mapRoadmapToDetailDto(row: RoadmapWithRelations): RoadmapDetailDto {
  return {
    ...mapRoadmapToSummaryDto(row),
    items: row.items.map(mapRoadmapItemToDto),
    aiConfigured: isGeminiConfigured(),
  };
}
