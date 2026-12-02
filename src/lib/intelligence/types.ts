export type JobFreshnessStatus = "just_opened" | "fresh" | "active" | "stale";

export type JobGhostRiskStatus = "healthy" | "stale_watch" | "likely_ghost";

export interface JobPulseDto {
  ageHours: number;
  freshness: JobFreshnessStatus;
  ghostRisk: JobGhostRiskStatus;
  repostCount: number;
  firstSeenAt: string;
  badgeLabel: string;
  tooltip: string;
}

export interface MarketKpiDto {
  totalOpenJobs: number;
  activeCompaniesCount: number;
  justOpened6hCount: number;
  opened24hCount: number;
  opened7dCount: number;
  remoteOrHybridPercent: number;
  ghostRiskCount: number;
  disclosedSalaryCount: number;
  medianSalaryLpa: number | null;
}

export interface PostingVelocityPointDto {
  date: string;
  opened: number;
  closed: number;
  reposted: number;
}

export interface SkillDemandDto {
  skillName: string;
  normalizedSkill: string;
  category: string | null;
  openJobsCount: number;
  sharePercent: number;
}

export interface CityDemandDto {
  location: string;
  openJobsCount: number;
  sharePercent: number;
}

export interface WorkModeSplitDto {
  workMode: "REMOTE" | "HYBRID" | "ONSITE" | "UNSPECIFIED";
  label: string;
  count: number;
  percent: number;
}

export interface ExperienceBandDto {
  band: "0-2" | "2-5" | "5-8" | "8+" | "unspecified";
  label: string;
  count: number;
  percent: number;
}

export interface SalaryBandInsightDto {
  band: string;
  label: string;
  minLpa: number;
  medianLpa: number;
  maxLpa: number;
  sampleSize: number;
}

export interface SalaryInsightDto {
  overall: {
    minLpa: number;
    medianLpa: number;
    maxLpa: number;
    sampleSize: number;
  } | null;
  byExperienceBand: SalaryBandInsightDto[];
}

export type CompanyHealthStatus = "surging" | "active" | "cooling" | "high_repost";

export interface CompanyVelocityDto {
  slug: string;
  name: string;
  openJobsCount: number;
  indiaJobsCount: number;
  opened14d: number;
  closed14d: number;
  netVelocity14d: number;
  medianDaysToClose: number | null;
  ghostRiskJobsCount: number;
  healthStatus: CompanyHealthStatus;
}

export interface MarketIntelligenceDto {
  snapshotKey: string;
  ingestionRunId: string | null;
  generatedAt: string;
  kpis: MarketKpiDto;
  velocity14d: PostingVelocityPointDto[];
  topSkills: SkillDemandDto[];
  topCities: CityDemandDto[];
  workModeSplit: WorkModeSplitDto[];
  experienceBands: ExperienceBandDto[];
  salaryInsights: SalaryInsightDto;
  companyVelocity: CompanyVelocityDto[];
}
