import type { Prisma } from "@prisma/client";
import { createHash } from "crypto";
import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";
import {
  buildResumeStorageKey,
  deleteResumeObject,
  getResumeSignedUrl,
  uploadResumeObject,
} from "@/lib/r2";
import {
  type ExtractedResumeSkill,
  parseResumeBuffer,
  validateResumeFile,
} from "@/lib/resume-parser";
import { MAX_RESUMES_PER_USER, type ResumeVersionSummary } from "@/lib/resume-types";
import { resolveCanonicalSkill } from "@/lib/skills-dictionary";

export { MAX_RESUMES_PER_USER, type ResumeVersionSummary };
export const SIGNED_URL_EXPIRES_IN_SECONDS = 300;
const DEFAULT_RESUME_CONTAINER_TITLE = "Uploaded Resumes";

export const resumePatchSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, "Resume label cannot be empty")
      .max(80, "Resume label must be 80 characters or fewer")
      .optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((data) => data.label !== undefined || data.isDefault !== undefined, {
    message: "Provide at least one field to update (label or isDefault)",
  });

export type ResumePatchInput = z.infer<typeof resumePatchSchema>;

type ResumeVersionRow = {
  id: string;
  resumeId: string;
  userId: string;
  label: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  r2ObjectKey: string;
  isDefault: boolean;
  extractedSkills: Prisma.JsonValue;
  totalExperienceYears: number | null;
  detectedRoles: string[];
  createdAt: Date;
  updatedAt: Date;
};

function parseExtractedSkillsJson(raw: Prisma.JsonValue): ExtractedResumeSkill[] {
  if (!Array.isArray(raw)) return [];
  const validSources = new Set(["experience", "skills_section", "general"]);
  const result: ExtractedResumeSkill[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.name === "string" &&
      typeof item.source === "string" &&
      validSources.has(item.source)
    ) {
      result.push({
        name: item.name,
        source: item.source as ExtractedResumeSkill["source"],
      });
    }
  }
  return result;
}

function mapResumeVersionSummary(row: ResumeVersionRow): ResumeVersionSummary {
  return {
    id: row.id,
    label: row.label,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    storageKey: row.r2ObjectKey,
    isDefault: row.isDefault,
    extractedSkills: parseExtractedSkillsJson(row.extractedSkills),
    estimatedYears: row.totalExperienceYears,
    detectedRoles: row.detectedRoles,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function deriveDefaultLabel(fileName: string, rawLabel?: string | null): string {
  const trimmed = rawLabel?.trim();
  if (trimmed) {
    return trimmed.slice(0, 80);
  }
  const withoutExtension = fileName.replace(/\.(pdf|docx)$/i, "").trim();
  return (withoutExtension || "Resume").slice(0, 80);
}

/**
 * List all resume versions belonging to `sessionUserId`, ordered by default first then newest.
 * Intentionally omits `extractedText` / `parsedText` for compact list responses.
 */
export async function listUserResumes(sessionUserId: string): Promise<ResumeVersionSummary[]> {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }

  const rows = await prisma.resumeVersion.findMany({
    where: { userId: sessionUserId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      resumeId: true,
      userId: true,
      label: true,
      fileName: true,
      mimeType: true,
      fileSizeBytes: true,
      r2ObjectKey: true,
      isDefault: true,
      extractedSkills: true,
      totalExperienceYears: true,
      detectedRoles: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return rows.map(mapResumeVersionSummary);
}

/**
 * Validate, parse, upload to private R2, and persist a new resume version.
 * Enforces the 10-version per-user cap and maintains a single default resume per user.
 */
export async function uploadAndCreateResume(params: {
  sessionUserId: string;
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  label?: string | null;
  setAsDefault?: boolean;
}): Promise<ResumeVersionSummary> {
  const { sessionUserId, fileBuffer, fileName, mimeType, label, setAsDefault = false } = params;
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }
  assertOwnership(user.id, sessionUserId);

  const existingCount = await prisma.resumeVersion.count({
    where: { userId: sessionUserId },
  });
  if (existingCount >= MAX_RESUMES_PER_USER) {
    throw new BadRequestError(
      `Maximum limit of ${MAX_RESUMES_PER_USER} resume versions reached. Delete an older version to upload a new one.`,
    );
  }

  const validatedFile = validateResumeFile(fileBuffer, mimeType, fileName);
  const parsed = await parseResumeBuffer(fileBuffer, validatedFile.mimeType, fileName);

  const storageKey = buildResumeStorageKey(sessionUserId, validatedFile.extension);
  const checksumSha256 = createHash("sha256").update(fileBuffer).digest("hex");
  const resolvedLabel = deriveDefaultLabel(fileName, label);

  await uploadResumeObject(storageKey, fileBuffer, validatedFile.mimeType);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const currentCount = await tx.resumeVersion.count({
        where: { userId: sessionUserId },
      });
      if (currentCount >= MAX_RESUMES_PER_USER) {
        throw new BadRequestError(
          `Maximum limit of ${MAX_RESUMES_PER_USER} resume versions reached. Delete an older version to upload a new one.`,
        );
      }

      const parentResume = await tx.resume.upsert({
        where: {
          userId_title: {
            userId: sessionUserId,
            title: DEFAULT_RESUME_CONTAINER_TITLE,
          },
        },
        update: {},
        create: {
          userId: sessionUserId,
          title: DEFAULT_RESUME_CONTAINER_TITLE,
          isPrimary: true,
        },
      });

      const aggregate = await tx.resumeVersion.aggregate({
        where: { resumeId: parentResume.id },
        _max: { versionNumber: true },
      });
      const nextVersionNumber = (aggregate._max.versionNumber ?? 0) + 1;

      const shouldSetDefault = currentCount === 0 || setAsDefault;
      if (shouldSetDefault) {
        await tx.resumeVersion.updateMany({
          where: { userId: sessionUserId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const version = await tx.resumeVersion.create({
        data: {
          resumeId: parentResume.id,
          userId: sessionUserId,
          versionNumber: nextVersionNumber,
          label: resolvedLabel,
          fileName,
          mimeType: validatedFile.mimeType,
          fileSizeBytes: fileBuffer.length,
          r2ObjectKey: storageKey,
          checksumSha256,
          isDefault: shouldSetDefault,
          extractedText: parsed.parsedText,
          extractedSkills: parsed.skills as unknown as Prisma.InputJsonValue,
          totalExperienceYears: parsed.estimatedYears,
          detectedRoles: parsed.detectedRoles,
          parsedAt: new Date(),
        },
        select: {
          id: true,
          resumeId: true,
          userId: true,
          label: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          r2ObjectKey: true,
          isDefault: true,
          extractedSkills: true,
          totalExperienceYears: true,
          detectedRoles: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (parsed.skills.length > 0) {
        await tx.resumeSkill.createMany({
          data: parsed.skills.map((skill) => {
            const canonical = resolveCanonicalSkill(skill.name);
            return {
              resumeVersionId: version.id,
              userId: sessionUserId,
              skillName: skill.name,
              normalizedSkill: canonical?.normalized ?? skill.name.toLowerCase(),
              category: canonical?.category ?? null,
            };
          }),
          skipDuplicates: true,
        });
      }

      if (shouldSetDefault) {
        await tx.resume.update({
          where: { id: parentResume.id },
          data: { currentVersionId: version.id, isPrimary: true },
        });
      }

      return version;
    });

    return mapResumeVersionSummary(created);
  } catch (error) {
    await deleteResumeObject(storageKey).catch((cleanupError) => {
      logger.warn("Failed to clean up orphaned R2 resume object after DB error", {
        storageKey,
        err: cleanupError,
      });
    });
    throw error;
  }
}

/** Rename a resume version or atomically set it as the user's single default resume. */
export async function updateUserResume(
  sessionUserId: string,
  resumeId: string,
  input: ResumePatchInput,
): Promise<ResumeVersionSummary> {
  const prisma = getPrisma();

  const existing = await prisma.resumeVersion.findUnique({
    where: { id: resumeId },
    select: {
      id: true,
      resumeId: true,
      userId: true,
      isDefault: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Resume version was not found");
  }
  assertOwnership(existing.userId, sessionUserId);

  if (input.isDefault === false && existing.isDefault) {
    throw new BadRequestError("Select another resume to change your default resume.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (input.isDefault === true) {
      await tx.resumeVersion.updateMany({
        where: { userId: sessionUserId, isDefault: true, NOT: { id: resumeId } },
        data: { isDefault: false },
      });

      await tx.resume.update({
        where: { id: existing.resumeId },
        data: { currentVersionId: resumeId },
      });
    }

    return tx.resumeVersion.update({
      where: { id: resumeId },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.isDefault === true ? { isDefault: true } : {}),
      },
      select: {
        id: true,
        resumeId: true,
        userId: true,
        label: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        r2ObjectKey: true,
        isDefault: true,
        extractedSkills: true,
        totalExperienceYears: true,
        detectedRoles: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  return mapResumeVersionSummary(updated);
}

/** Verify ownership and generate a 5-minute presigned R2 download URL for a resume version. */
export async function getUserResumeDownloadUrl(
  sessionUserId: string,
  resumeId: string,
): Promise<{ url: string; expiresIn: number; fileName: string }> {
  const prisma = getPrisma();

  const existing = await prisma.resumeVersion.findUnique({
    where: { id: resumeId },
    select: {
      id: true,
      userId: true,
      fileName: true,
      r2ObjectKey: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Resume version was not found");
  }
  assertOwnership(existing.userId, sessionUserId);

  const url = await getResumeSignedUrl(
    existing.r2ObjectKey,
    existing.fileName,
    SIGNED_URL_EXPIRES_IN_SECONDS,
  );

  return {
    url,
    expiresIn: SIGNED_URL_EXPIRES_IN_SECONDS,
    fileName: existing.fileName,
  };
}

/**
 * Verify ownership, delete the DB record and R2 object, and promote the most
 * recent remaining resume to default if the deleted version was default.
 */
export async function deleteUserResume(
  sessionUserId: string,
  resumeId: string,
): Promise<{ deletedId: string; promotedDefaultId: string | null }> {
  const prisma = getPrisma();

  const existing = await prisma.resumeVersion.findUnique({
    where: { id: resumeId },
    select: {
      id: true,
      resumeId: true,
      userId: true,
      r2ObjectKey: true,
      isDefault: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Resume version was not found");
  }
  assertOwnership(existing.userId, sessionUserId);

  const promotedDefaultId = await prisma.$transaction(async (tx) => {
    await tx.resumeVersion.delete({
      where: { id: resumeId },
    });

    if (!existing.isDefault) {
      return null;
    }

    const nextDefault = await tx.resumeVersion.findFirst({
      where: { userId: sessionUserId },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    if (nextDefault) {
      await tx.resumeVersion.update({
        where: { id: nextDefault.id },
        data: { isDefault: true },
      });
      await tx.resume.update({
        where: { id: existing.resumeId },
        data: { currentVersionId: nextDefault.id },
      });
      return nextDefault.id;
    }

    await tx.resume.update({
      where: { id: existing.resumeId },
      data: { currentVersionId: null },
    });
    return null;
  });

  await deleteResumeObject(existing.r2ObjectKey);

  return {
    deletedId: resumeId,
    promotedDefaultId,
  };
}
