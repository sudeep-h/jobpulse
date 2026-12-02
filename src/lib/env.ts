import { z } from "zod";

const postgresUrlSchema = z
  .string()
  .trim()
  .min(1, "Must be a non-empty PostgreSQL connection URL")
  .refine(
    (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "Must be a valid PostgreSQL URL starting with postgresql:// or postgres://",
  );

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.url("AUTH_URL must be a valid URL").optional(),
);

/** Schema for Neon PostgreSQL connection variables. */
export const databaseEnvSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  DIRECT_URL: postgresUrlSchema,
});

/** Schema for Auth.js v5 and Google OAuth variables. */
export const authEnvSchema = z.object({
  AUTH_SECRET: z.string().trim().min(16, "AUTH_SECRET must be at least 16 characters"),
  AUTH_URL: optionalUrl,
  AUTH_GOOGLE_ID: z.string().trim().min(1, "AUTH_GOOGLE_ID is required"),
  AUTH_GOOGLE_SECRET: z.string().trim().min(1, "AUTH_GOOGLE_SECRET is required"),
});

/** Schema for private Cloudflare R2 object storage variables. */
export const r2EnvSchema = z.object({
  R2_ACCOUNT_ID: z.string().trim().min(1, "R2_ACCOUNT_ID is required"),
  R2_ACCESS_KEY_ID: z.string().trim().min(1, "R2_ACCESS_KEY_ID is required"),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1, "R2_SECRET_ACCESS_KEY is required"),
  R2_BUCKET_NAME: z.string().trim().min(1, "R2_BUCKET_NAME is required"),
  R2_ENDPOINT: optionalUrl,
});

/** Schema for optional external job-market feed and runtime settings. */
export const optionalEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  ADZUNA_APP_ID: optionalNonEmptyString,
  ADZUNA_APP_KEY: optionalNonEmptyString,
  CRON_SECRET: optionalNonEmptyString,
});

/** Schema for authenticated scheduled cron endpoints. */
export const cronEnvSchema = z.object({
  CRON_SECRET: z.string().trim().min(16, "CRON_SECRET must be at least 16 characters"),
});

/** Schema for optional Gemini AI deep match analysis. */
export const geminiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().min(1, "GEMINI_API_KEY is required"),
  GEMINI_MODEL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  ),
});

/** Complete server environment schema combining all JobPulse subsystems. */
export const serverEnvSchema = databaseEnvSchema
  .merge(authEnvSchema)
  .merge(r2EnvSchema)
  .merge(optionalEnvSchema);

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type R2Env = z.infer<typeof r2EnvSchema>;
export type OptionalEnv = z.infer<typeof optionalEnvSchema>;
export type CronEnv = z.infer<typeof cronEnvSchema>;
export type GeminiEnv = z.infer<typeof geminiEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function formatZodIssues(issues: z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "env";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

function parseSection<T extends z.ZodTypeAny>(
  schema: T,
  source: NodeJS.ProcessEnv,
  scopeName: string,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid ${scopeName} environment configuration: ${formatZodIssues(result.error.issues)}`,
    );
  }
  return result.data;
}

let cachedServerEnv: ServerEnv | null = null;

/**
 * Validate and return the full server environment configuration.
 * Validation runs on demand so build-time static analysis does not fail
 * when runtime secrets are absent.
 */
export function getEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  if (source === process.env && cachedServerEnv) {
    return cachedServerEnv;
  }
  const parsed = parseSection(serverEnvSchema, source, "server");
  if (source === process.env) {
    cachedServerEnv = parsed;
  }
  return parsed;
}

/** Validate and return Neon PostgreSQL environment variables. */
export function getDatabaseEnv(source: NodeJS.ProcessEnv = process.env): DatabaseEnv {
  return parseSection(databaseEnvSchema, source, "database");
}

/** Validate and return Auth.js + Google OAuth environment variables. */
export function getAuthEnv(source: NodeJS.ProcessEnv = process.env): AuthEnv {
  return parseSection(authEnvSchema, source, "auth");
}

/** Non-throwing check indicating whether Auth.js + Google OAuth env vars are configured. */
export function isAuthConfigured(source: NodeJS.ProcessEnv = process.env): boolean {
  return authEnvSchema.safeParse(source).success;
}

/** Validate and return Cloudflare R2 environment variables. */
export function getR2Env(source: NodeJS.ProcessEnv = process.env): R2Env {
  return parseSection(r2EnvSchema, source, "r2");
}

/** Non-throwing check indicating whether Cloudflare R2 storage env vars are configured. */
export function isR2Configured(source: NodeJS.ProcessEnv = process.env): boolean {
  return r2EnvSchema.safeParse(source).success;
}

/** Validate and return optional integration and logging variables. */
export function getOptionalEnv(source: NodeJS.ProcessEnv = process.env): OptionalEnv {
  return parseSection(optionalEnvSchema, source, "optional");
}

/** Validate and return CRON_SECRET for scheduled ingestion endpoints. */
export function getCronEnv(source: NodeJS.ProcessEnv = process.env): CronEnv {
  return parseSection(cronEnvSchema, source, "cron");
}

/** Validate and return Gemini AI configuration for on-demand deep analysis. */
export function getGeminiEnv(source: NodeJS.ProcessEnv = process.env): GeminiEnv {
  return parseSection(geminiEnvSchema, source, "gemini");
}

/** Non-throwing check indicating whether Gemini AI deep analysis is configured. */
export function isGeminiConfigured(source: NodeJS.ProcessEnv = process.env): boolean {
  return geminiEnvSchema.safeParse(source).success;
}

/** Reset cached environment (intended for tests). */
export function resetEnvCache(): void {
  cachedServerEnv = null;
}
