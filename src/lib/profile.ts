import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { NotFoundError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";

export const ALLOWED_WORK_MODES = ["ONSITE", "HYBRID", "REMOTE"] as const;
export type PreferredWorkMode = (typeof ALLOWED_WORK_MODES)[number];

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

export const profileUpdateSchema = z.object({
  headline: z
    .string()
    .trim()
    .max(160, "Headline must be 160 characters or fewer")
    .nullable()
    .optional(),
  experienceYears: z
    .number({ message: "Experience years must be a valid number" })
    .finite("Experience years must be a finite number")
    .min(0, "Experience years cannot be negative")
    .max(50, "Experience years must be 50 or fewer")
    .nullable()
    .optional(),
  preferredLocations: z
    .array(z.string().trim().min(1, "Location cannot be empty").max(80))
    .max(15, "Select at most 15 preferred locations")
    .optional(),
  preferredWorkModes: z
    .array(z.enum(ALLOWED_WORK_MODES))
    .max(3, "Select at most 3 work modes")
    .optional(),
  targetRoles: z
    .array(z.string().trim().min(1, "Target role cannot be empty").max(80))
    .max(10, "Select at most 10 target roles")
    .optional(),
});

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export interface UserProfileResponse {
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
  profile: {
    id: string;
    userId: string;
    headline: string | null;
    experienceYears: number | null;
    preferredLocations: string[];
    preferredWorkModes: PreferredWorkMode[];
    targetRoles: string[];
    updatedAt: string;
  };
}

function toPreferredWorkModes(
  modes: readonly string[] | undefined,
  legacyMode: string | undefined,
): PreferredWorkMode[] {
  const allowedSet = new Set<string>(ALLOWED_WORK_MODES);
  const filtered = (modes ?? []).filter((m): m is PreferredWorkMode => allowedSet.has(m));
  if (filtered.length > 0) {
    return Array.from(new Set(filtered));
  }
  if (legacyMode && allowedSet.has(legacyMode)) {
    return [legacyMode as PreferredWorkMode];
  }
  return [];
}

function toTargetRoles(roles: readonly string[] | undefined, legacyRole: string | null): string[] {
  if (roles && roles.length > 0) {
    return dedupeStrings([...roles]);
  }
  if (legacyRole && legacyRole.trim()) {
    return [legacyRole.trim()];
  }
  return [];
}

function mapProfileResponse(
  user: { id: string; name: string | null; email: string; image: string | null },
  profile: {
    id: string;
    userId: string;
    headline: string | null;
    yearsOfExperience: number | null;
    preferredLocations: string[];
    preferredWorkModes: string[];
    preferredWorkMode: string;
    targetRoles: string[];
    targetRole: string | null;
    updatedAt: Date;
  },
): UserProfileResponse {
  return {
    user,
    profile: {
      id: profile.id,
      userId: profile.userId,
      headline: profile.headline,
      experienceYears: profile.yearsOfExperience,
      preferredLocations: dedupeStrings(profile.preferredLocations),
      preferredWorkModes: toPreferredWorkModes(
        profile.preferredWorkModes,
        profile.preferredWorkMode,
      ),
      targetRoles: toTargetRoles(profile.targetRoles, profile.targetRole),
      updatedAt: profile.updatedAt.toISOString(),
    },
  };
}

/**
 * Retrieve the authenticated user's profile, creating a default row if missing.
 * Enforces strict server-side ownership.
 */
export async function getOrCreateUserProfile(
  sessionUserId: string,
): Promise<UserProfileResponse> {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
    },
  });

  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }

  assertOwnership(user.id, sessionUserId);

  const profile = await prisma.userProfile.upsert({
    where: { userId: sessionUserId },
    update: {},
    create: {
      userId: sessionUserId,
      preferredLocations: [],
      preferredWorkModes: [],
      targetRoles: [],
    },
  });

  assertOwnership(profile.userId, sessionUserId);

  return mapProfileResponse(user, profile);
}

/**
 * Update the authenticated user's profile fields strictly scoped to `sessionUserId`.
 */
export async function updateUserProfile(
  sessionUserId: string,
  input: ProfileUpdateInput,
): Promise<UserProfileResponse> {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
    },
  });

  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }

  assertOwnership(user.id, sessionUserId);

  const existing = await prisma.userProfile.findUnique({
    where: { userId: sessionUserId },
    select: { userId: true },
  });

  if (existing) {
    assertOwnership(existing.userId, sessionUserId);
  }

  const normalizedHeadline =
    input.headline !== undefined
      ? input.headline === null || input.headline === ""
        ? null
        : input.headline
      : undefined;

  const normalizedLocations =
    input.preferredLocations !== undefined
      ? dedupeStrings(input.preferredLocations)
      : undefined;

  const normalizedWorkModes =
    input.preferredWorkModes !== undefined
      ? Array.from(new Set(input.preferredWorkModes))
      : undefined;

  const normalizedTargetRoles =
    input.targetRoles !== undefined ? dedupeStrings(input.targetRoles) : undefined;

  const profile = await prisma.userProfile.upsert({
    where: { userId: sessionUserId },
    create: {
      userId: sessionUserId,
      headline: normalizedHeadline ?? null,
      yearsOfExperience: input.experienceYears ?? null,
      preferredLocations: normalizedLocations ?? [],
      preferredWorkModes: normalizedWorkModes ?? [],
      preferredWorkMode: normalizedWorkModes?.[0] ?? "UNKNOWN",
      targetRoles: normalizedTargetRoles ?? [],
      targetRole: normalizedTargetRoles?.[0] ?? null,
    },
    update: {
      ...(normalizedHeadline !== undefined ? { headline: normalizedHeadline } : {}),
      ...(input.experienceYears !== undefined
        ? { yearsOfExperience: input.experienceYears }
        : {}),
      ...(normalizedLocations !== undefined
        ? { preferredLocations: normalizedLocations }
        : {}),
      ...(normalizedWorkModes !== undefined
        ? {
            preferredWorkModes: normalizedWorkModes,
            preferredWorkMode: normalizedWorkModes[0] ?? "UNKNOWN",
          }
        : {}),
      ...(normalizedTargetRoles !== undefined
        ? {
            targetRoles: normalizedTargetRoles,
            targetRole: normalizedTargetRoles[0] ?? null,
          }
        : {}),
    },
  });

  assertOwnership(profile.userId, sessionUserId);

  return mapProfileResponse(user, profile);
}
