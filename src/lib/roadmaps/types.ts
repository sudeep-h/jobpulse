export type RoadmapResourceType = "docs" | "guide" | "practice";

export interface RoadmapResourceDto {
  title: string;
  url: string;
  type: RoadmapResourceType;
}

export type RoadmapPriority = "P0_REQUIRED" | "P1_TRANSFERABLE" | "P2_PREFERRED";

export type RoadmapItemStatusDto = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export interface RoadmapItemDto {
  id: string;
  roadmapId: string;
  skillName: string;
  priority: RoadmapPriority;
  title: string;
  description: string;
  bridgeFromSkill: string | null;
  suggestedProject: string;
  resources: RoadmapResourceDto[];
  estimatedHours: number;
  status: RoadmapItemStatusDto;
  sortOrder: number;
  completedAt: string | null;
  updatedAt: string;
}

export interface RoadmapLinkedJobSummaryDto {
  id: string;
  title: string;
  companyName: string;
  companySlug: string;
  locationRaw: string;
  workMode: string;
}

export interface RoadmapSummaryDto {
  id: string;
  jobId: string | null;
  resumeVersionId: string | null;
  resumeLabel: string | null;
  targetSkill: string | null;
  title: string;
  summary: string;
  totalEstimatedHours: number;
  remainingEstimatedHours: number;
  completionPercent: number;
  totalItems: number;
  completedItems: number;
  aiEnrichedAt: string | null;
  createdAt: string;
  updatedAt: string;
  job: RoadmapLinkedJobSummaryDto | null;
}

export interface RoadmapDetailDto extends RoadmapSummaryDto {
  items: RoadmapItemDto[];
  aiConfigured: boolean;
}

export interface UpdateRoadmapItemStatusResultDto {
  item: RoadmapItemDto;
  completionPercent: number;
  completedItems: number;
  totalItems: number;
  remainingEstimatedHours: number;
}
