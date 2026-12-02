import type { MatchTier } from "@/lib/matching/types";

export const APPLICATION_STAGES = [
  "SAVED",
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
] as const;

export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export interface ApplicationStageMeta {
  stage: ApplicationStage;
  label: string;
  badgeClassName: string;
  dotClassName: string;
  isTerminal: boolean;
}

export const APPLICATION_STAGE_META: Record<ApplicationStage, ApplicationStageMeta> = {
  SAVED: {
    stage: "SAVED",
    label: "Saved",
    badgeClassName: "bg-[#F1F3F4] text-[#3C4043]",
    dotClassName: "bg-[#80868B]",
    isTerminal: false,
  },
  APPLIED: {
    stage: "APPLIED",
    label: "Applied",
    badgeClassName: "bg-[#E8F0FE] text-[#1967D2]",
    dotClassName: "bg-[#1A73E8]",
    isTerminal: false,
  },
  SCREENING: {
    stage: "SCREENING",
    label: "Screening",
    badgeClassName: "bg-[#FEF7E0] text-[#B06000]",
    dotClassName: "bg-[#F9AB00]",
    isTerminal: false,
  },
  INTERVIEW: {
    stage: "INTERVIEW",
    label: "Interview",
    badgeClassName: "bg-[#F3E8FD] text-[#7627BB]",
    dotClassName: "bg-[#9334E6]",
    isTerminal: false,
  },
  OFFER: {
    stage: "OFFER",
    label: "Offer",
    badgeClassName: "bg-[#E6F4EA] text-[#137333]",
    dotClassName: "bg-[#1E8E3E]",
    isTerminal: false,
  },
  REJECTED: {
    stage: "REJECTED",
    label: "Rejected",
    badgeClassName: "bg-[#FCE8E6] text-[#C5221F]",
    dotClassName: "bg-[#D93025]",
    isTerminal: true,
  },
  WITHDRAWN: {
    stage: "WITHDRAWN",
    label: "Withdrawn",
    badgeClassName: "bg-[#F1F3F4] text-[#5F6368]",
    dotClassName: "bg-[#9AA0A6]",
    isTerminal: true,
  },
};

export interface ApplicationEventDto {
  id: string;
  applicationId: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  note: string | null;
  createdAt: string;
}

export interface ApplicationLinkedJobDto {
  id: string;
  title: string;
  companyName: string;
  companySlug: string;
  locationRaw: string;
  workMode: string;
  applyUrl: string | null;
  jobUrl: string | null;
  companyCareersUrl: string | null;
}

export interface ApplicationSummaryDto {
  id: string;
  jobId: string;
  resumeVersionId: string | null;
  resumeLabel: string | null;
  stage: ApplicationStage;
  matchScore: number | null;
  matchTier: MatchTier | null;
  appliedAt: string | null;
  interviewAt: string | null;
  followUpAt: string | null;
  notes: string | null;
  latestEventAt: string;
  createdAt: string;
  updatedAt: string;
  job: ApplicationLinkedJobDto;
}

export interface ApplicationDetailDto extends ApplicationSummaryDto {
  events: ApplicationEventDto[];
  resumes: Array<{
    id: string;
    label: string;
    isDefault: boolean;
  }>;
}

export interface ApplicationStatsDto {
  total: number;
  byStage: Record<ApplicationStage, number>;
  activeCount: number;
  upcomingInterviewsCount: number;
  overdueFollowUpsCount: number;
  responseRatePercent: number;
}

export interface ApplicationsWorkspaceDto {
  applications: ApplicationSummaryDto[];
  stats: ApplicationStatsDto;
}

export interface JobApplicationStatusDto {
  tracked: boolean;
  applicationId: string | null;
  stage: ApplicationStage | null;
}
