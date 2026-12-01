import type {
  DeterministicMatchResult,
  MatchingProvider,
  MatchJobInput,
  MatchResumeInput,
  MatchTier,
  MatchUserProfileInput,
  PartialSkillMatch,
} from "@/lib/matching/types";
import type { SkillSectionSource } from "@/lib/resume-types";
import {
  classifyJobSkills,
  getRelatedSkills,
  resolveCanonicalSkill,
} from "@/lib/skills-dictionary";

const SECTION_PRIORITY: Record<SkillSectionSource, number> = {
  experience: 3,
  skills_section: 2,
  general: 1,
};

const ROLE_STOP_WORDS = new Set([
  "engineer",
  "developer",
  "programmer",
  "senior",
  "sr",
  "junior",
  "jr",
  "staff",
  "principal",
  "lead",
  "ii",
  "iii",
  "iv",
  "1",
  "2",
  "3",
  "i",
  "and",
  "the",
  "of",
  "for",
]);

const ROLE_FAMILIES: Array<{ family: string; pattern: RegExp }> = [
  { family: "backend", pattern: /\b(back[\s-]?end|api|server|distributed|microservices)\b/i },
  { family: "frontend", pattern: /\b(front[\s-]?end|ui|react|angular|vue)\b/i },
  { family: "fullstack", pattern: /\b(full[\s-]?stack)\b/i },
  { family: "general_swe", pattern: /\b(software|sde|product\s+engineer|application)\b/i },
  { family: "devops", pattern: /\b(devops|sre|site\s+reliability|platform|cloud|infrastructure)\b/i },
  { family: "data", pattern: /\b(data\s+engineer|etl|analytics\s+engineer|warehouse)\b/i },
  { family: "ml_ai", pattern: /\b(machine\s+learning|ml|ai|data\s+scientist|nlp|llm)\b/i },
  { family: "mobile", pattern: /\b(mobile|android|ios|react\s+native|flutter)\b/i },
  { family: "qa", pattern: /\b(qa|sdet|quality|test\s+automation)\b/i },
  { family: "security", pattern: /\b(security|appsec|infosec)\b/i },
  { family: "management", pattern: /\b(engineering\s+manager|tech(?:nical)?\s+lead|architect)\b/i },
];

export function scoreToTier(score: number): MatchTier {
  if (score >= 75) return "strong";
  if (score >= 55) return "good";
  if (score >= 35) return "stretch";
  return "low";
}

function buildResumeSkillMap(resume: MatchResumeInput): Map<string, SkillSectionSource> {
  const map = new Map<string, SkillSectionSource>();
  for (const item of resume.extractedSkills) {
    const canonical = resolveCanonicalSkill(item.name)?.name ?? item.name.trim();
    if (!canonical) continue;
    const prev = map.get(canonical);
    if (!prev || SECTION_PRIORITY[item.source] > SECTION_PRIORITY[prev]) {
      map.set(canonical, item.source);
    }
  }
  return map;
}

function scoreSkillGroup(
  jobSkills: string[],
  resumeSkillMap: Map<string, SkillSectionSource>,
  matchedSkills: string[],
  matchedSeen: Set<string>,
  partialSkills: PartialSkillMatch[],
  partialSeen: Set<string>,
  missingBucket: string[],
): number {
  if (jobSkills.length === 0) {
    return 1.0;
  }

  let totalCredit = 0;

  for (const jobSkill of jobSkills) {
    const exactSource = resumeSkillMap.get(jobSkill);
    if (exactSource) {
      totalCredit += exactSource === "experience" ? 1.0 : 0.85;
      if (!matchedSeen.has(jobSkill)) {
        matchedSeen.add(jobSkill);
        matchedSkills.push(jobSkill);
      }
      continue;
    }

    const relatedCandidates = getRelatedSkills(jobSkill);
    const matchedRelated = relatedCandidates.find((rel) => resumeSkillMap.has(rel));
    if (matchedRelated) {
      totalCredit += 0.5;
      const key = `${jobSkill}->${matchedRelated}`;
      if (!partialSeen.has(key)) {
        partialSeen.add(key);
        partialSkills.push({ jobSkill, resumeSkill: matchedRelated });
      }
      continue;
    }

    missingBucket.push(jobSkill);
  }

  return totalCredit / jobSkills.length;
}

function scoreExperienceFit(
  candidateYears: number | null,
  minYears: number | null,
  maxYears: number | null,
): { ratio: number; summary: string } {
  if (minYears === null && maxYears === null) {
    return {
      ratio: 1.0,
      summary: "No explicit years of experience listed on this role (neutral fit).",
    };
  }

  const rangeLabel =
    minYears !== null && maxYears !== null
      ? `${minYears}–${maxYears} yrs`
      : minYears !== null
        ? `${minYears}+ yrs`
        : `up to ${maxYears} yrs`;

  if (candidateYears === null) {
    return {
      ratio: 0.6,
      summary: `Role asks for ${rangeLabel}; resume years were not explicitly detected.`,
    };
  }

  if (maxYears !== null && candidateYears > maxYears) {
    return {
      ratio: 0.85,
      summary: `${candidateYears} yrs experience exceeds the ${rangeLabel} range slightly.`,
    };
  }

  if (minYears !== null && candidateYears < minYears) {
    const gap = minYears - candidateYears;
    if (gap <= 1) {
      return {
        ratio: 0.75,
        summary: `${candidateYears} yrs experience is within 1 year of the ${rangeLabel} target.`,
      };
    }
    if (gap <= 2) {
      return {
        ratio: 0.5,
        summary: `${candidateYears} yrs experience is ~${Math.round(gap * 10) / 10} yrs under ${rangeLabel}.`,
      };
    }
    return {
      ratio: 0.2,
      summary: `${candidateYears} yrs experience is significantly under the ${rangeLabel} requirement.`,
    };
  }

  return {
    ratio: 1.0,
    summary: `${candidateYears} yrs experience aligns directly with the ${rangeLabel} requirement.`,
  };
}

function tokenizeRole(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9+#/]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !ROLE_STOP_WORDS.has(token));
}

function extractRoleFamilies(title: string): Set<string> {
  const families = new Set<string>();
  for (const entry of ROLE_FAMILIES) {
    if (entry.pattern.test(title)) {
      families.add(entry.family);
    }
  }
  return families;
}

function areCompatibleFamilies(a: Set<string>, b: Set<string>): boolean {
  for (const fam of a) {
    if (b.has(fam)) return true;
  }
  const hasFullstackA = a.has("fullstack");
  const hasFullstackB = b.has("fullstack");
  if (
    (hasFullstackA && (b.has("backend") || b.has("frontend") || b.has("general_swe"))) ||
    (hasFullstackB && (a.has("backend") || a.has("frontend") || a.has("general_swe")))
  ) {
    return true;
  }
  if (
    (a.has("general_swe") && (b.has("backend") || b.has("frontend") || b.has("fullstack"))) ||
    (b.has("general_swe") && (a.has("backend") || a.has("frontend") || a.has("fullstack")))
  ) {
    return true;
  }
  return false;
}

function scoreRoleAlignment(
  jobTitle: string,
  resume: MatchResumeInput,
  userProfile?: MatchUserProfileInput | null,
): number {
  const candidateRoles = Array.from(
    new Set([
      ...resume.detectedRoles,
      ...(userProfile?.targetRoles ?? []),
    ].map((r) => r.trim()).filter(Boolean)),
  );

  if (candidateRoles.length === 0) {
    return 0.6;
  }

  const jobLower = jobTitle.toLowerCase();
  const jobTokens = new Set(tokenizeRole(jobTitle));
  const jobFamilies = extractRoleFamilies(jobTitle);

  let bestScore = 0.25;
  for (const role of candidateRoles) {
    const roleLower = role.toLowerCase();
    if (jobLower.includes(roleLower) || roleLower.includes(jobLower)) {
      return 1.0;
    }

    const roleTokens = tokenizeRole(role);
    const sharedTokens = roleTokens.filter((t) => jobTokens.has(t));
    const roleFamilies = extractRoleFamilies(role);

    if (
      sharedTokens.length > 0 &&
      roleTokens.length > 0 &&
      sharedTokens.length / Math.max(roleTokens.length, jobTokens.size) >= 0.5
    ) {
      bestScore = Math.max(bestScore, 0.9);
      continue;
    }

    const exactFamilyOverlap = Array.from(roleFamilies).some((f) => jobFamilies.has(f));
    if (exactFamilyOverlap) {
      bestScore = Math.max(bestScore, 0.9);
      continue;
    }

    if (areCompatibleFamilies(roleFamilies, jobFamilies)) {
      bestScore = Math.max(bestScore, 0.75);
      continue;
    }

    if (sharedTokens.length > 0) {
      bestScore = Math.max(bestScore, 0.6);
    }
  }

  return bestScore;
}

function scoreLocationAndWorkMode(
  job: MatchJobInput,
  userProfile?: MatchUserProfileInput | null,
): { ratio: number; label: string } {
  const prefLocations = (userProfile?.preferredLocations ?? [])
    .map((loc) => loc.trim().toLowerCase())
    .filter(Boolean);
  const prefModes = (userProfile?.preferredWorkModes ?? []).filter(Boolean);

  if (prefLocations.length === 0 && prefModes.length === 0) {
    return { ratio: 1.0, label: "No location preferences set (neutral fit)" };
  }

  const jobWorkMode = job.workMode.toUpperCase();
  if (jobWorkMode === "REMOTE") {
    return { ratio: 1.0, label: "Remote role is location-compatible" };
  }

  const cityLower = job.city?.trim().toLowerCase() ?? "";
  const rawLocLower = job.locationRaw.toLowerCase();
  const cityMatch = prefLocations.some((pref) => {
    if (pref.includes("remote")) return false;
    return (
      (cityLower && (cityLower === pref || cityLower.includes(pref) || pref.includes(cityLower))) ||
      rawLocLower.includes(pref)
    );
  });

  const modeAllowed = prefModes.length === 0 || prefModes.includes(jobWorkMode);

  if (cityMatch) {
    if (jobWorkMode === "HYBRID") {
      return { ratio: 0.9, label: `Hybrid role in preferred hub (${job.city ?? job.locationRaw})` };
    }
    return modeAllowed
      ? { ratio: 1.0, label: `Exact location match (${job.city ?? job.locationRaw})` }
      : { ratio: 0.8, label: `Preferred city match (${job.city ?? job.locationRaw})` };
  }

  if (prefLocations.length === 0 && modeAllowed) {
    return jobWorkMode === "HYBRID"
      ? { ratio: 0.9, label: "Hybrid work mode aligns with preferences" }
      : { ratio: 1.0, label: `${jobWorkMode.toLowerCase()} work mode aligns with preferences` };
  }

  return {
    ratio: 0.3,
    label: `Location (${job.city ?? job.locationRaw}) is outside your preferred hubs`,
  };
}

/**
 * Compute a transparent, reproducible 0-100 match score and structured breakdown
 * between a candidate resume version, a job listing, and optional profile preferences.
 */
export function computeDeterministicMatch(
  resume: MatchResumeInput,
  job: MatchJobInput,
  userProfile?: MatchUserProfileInput | null,
): DeterministicMatchResult {
  const resumeSkillMap = buildResumeSkillMap(resume);
  const { requiredSkills, preferredSkills } = classifyJobSkills(
    job.descriptionText ?? "",
    job.skills,
  );

  const matchedSkills: string[] = [];
  const matchedSeen = new Set<string>();
  const partialSkills: PartialSkillMatch[] = [];
  const partialSeen = new Set<string>();
  const missingRequiredSkills: string[] = [];
  const missingPreferredSkills: string[] = [];

  const requiredRatio = scoreSkillGroup(
    requiredSkills,
    resumeSkillMap,
    matchedSkills,
    matchedSeen,
    partialSkills,
    partialSeen,
    missingRequiredSkills,
  );

  const preferredRatio = scoreSkillGroup(
    preferredSkills,
    resumeSkillMap,
    matchedSkills,
    matchedSeen,
    partialSkills,
    partialSeen,
    missingPreferredSkills,
  );

  // When a job has no preferred skills, roll the 15% weight into required skills (total 65%)
  let requiredWeight = 0.5;
  let preferredWeight = 0.15;
  if (preferredSkills.length === 0) {
    requiredWeight = 0.65;
    preferredWeight = 0;
  } else if (requiredSkills.length === 0) {
    requiredWeight = 0;
    preferredWeight = 0.65;
  }

  const candidateYears = resume.estimatedYears ?? userProfile?.experienceYears ?? null;
  const experience = scoreExperienceFit(
    candidateYears,
    job.experienceMinYears,
    job.experienceMaxYears,
  );
  const roleRatio = scoreRoleAlignment(job.title, resume, userProfile);
  const location = scoreLocationAndWorkMode(job, userProfile);

  const weightedScore =
    requiredRatio * requiredWeight +
    preferredRatio * preferredWeight +
    experience.ratio * 0.15 +
    roleRatio * 0.1 +
    location.ratio * 0.1;

  const overallScore = Math.max(0, Math.min(100, Math.round(weightedScore * 100)));
  const tier = scoreToTier(overallScore);

  const reasons: string[] = [];
  if (requiredSkills.length > 0) {
    const reqMatchedCount = requiredSkills.length - missingRequiredSkills.length;
    reasons.push(
      `Covers ${reqMatchedCount} of ${requiredSkills.length} required skills${
        partialSkills.length > 0
          ? ` (including ${partialSkills.length} transferable match${
              partialSkills.length > 1 ? "es" : ""
            })`
          : ""
      }.`,
    );
  } else if (preferredSkills.length > 0) {
    const prefMatchedCount = preferredSkills.length - missingPreferredSkills.length;
    reasons.push(
      `Matches ${prefMatchedCount} of ${preferredSkills.length} listed skills on this posting.`,
    );
  } else {
    reasons.push("No structured technical skills were extracted from this posting.");
  }

  reasons.push(experience.summary);

  if (missingRequiredSkills.length > 0) {
    const preview = missingRequiredSkills.slice(0, 3).join(", ");
    const extra =
      missingRequiredSkills.length > 3 ? ` (+${missingRequiredSkills.length - 3} more)` : "";
    reasons.push(`Key missing required skills: ${preview}${extra}.`);
  } else if (partialSkills.length > 0) {
    const pair = partialSkills[0];
    reasons.push(
      `Transferable stack credit: ${pair.resumeSkill} partially covers ${pair.jobSkill}.`,
    );
  }

  reasons.push(location.label + ".");

  return {
    overallScore,
    tier,
    categoryScores: {
      requiredSkills: Math.round(requiredRatio * 100),
      preferredSkills: Math.round(preferredRatio * 100),
      experience: Math.round(experience.ratio * 100),
      role: Math.round(roleRatio * 100),
      location: Math.round(location.ratio * 100),
    },
    requiredSkillsWeight: Math.round(requiredWeight * 100),
    preferredSkillsWeight: Math.round(preferredWeight * 100),
    matchedSkills,
    partialSkills,
    missingRequiredSkills,
    missingPreferredSkills,
    requiredSkillsCount: requiredSkills.length,
    preferredSkillsCount: preferredSkills.length,
    experienceSummary: experience.summary,
    reasons: reasons.slice(0, 4),
  };
}

export const deterministicMatchingProvider: MatchingProvider = {
  id: "deterministic-v1",
  score: ({ resume, job, userProfile }) =>
    computeDeterministicMatch(resume, job, userProfile),
};
