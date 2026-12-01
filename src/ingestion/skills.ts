import type { ExtractedSkill } from "@/ingestion/types";
import { COMPILED_SKILLS, skillMatchesText } from "@/lib/skills-dictionary";

/**
 * Deterministically extract IT skills from a job title and description
 * using the shared canonical JobPulse skill dictionary.
 */
export function extractSkillsFromText(title: string, descriptionText: string): ExtractedSkill[] {
  const titleText = title ?? "";
  const bodyText = descriptionText ?? "";
  const combined = `${titleText}\n${bodyText}`;

  const matched: ExtractedSkill[] = [];
  for (const skill of COMPILED_SKILLS) {
    if (!skillMatchesText(skill, combined)) {
      continue;
    }

    const inTitle = skillMatchesText(skill, titleText);

    matched.push({
      skillName: skill.name,
      normalizedSkill: skill.normalized,
      category: skill.category,
      isRequired: true,
      weight: inTitle ? 1.5 : 1.0,
    });
  }

  return matched;
}
