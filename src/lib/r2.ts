import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";
import { getR2Env } from "@/lib/env";

let cachedR2Client: S3Client | null = null;
let cachedR2Signature: string | null = null;

function getR2Endpoint(accountId: string, explicitEndpoint?: string): string {
  return explicitEndpoint ?? `https://${accountId}.r2.cloudflarestorage.com`;
}

function getR2Client(): { client: S3Client; bucketName: string } {
  const env = getR2Env();
  const endpoint = getR2Endpoint(env.R2_ACCOUNT_ID, env.R2_ENDPOINT);
  const signature = `${env.R2_ACCOUNT_ID}:${env.R2_ACCESS_KEY_ID}:${endpoint}`;

  if (!cachedR2Client || cachedR2Signature !== signature) {
    cachedR2Client = new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
    cachedR2Signature = signature;
  }

  return { client: cachedR2Client, bucketName: env.R2_BUCKET_NAME };
}

/** Build a private user-scoped R2 object key under `resumes/${userId}/${uuid}.${ext}`. */
export function buildResumeStorageKey(userId: string, extension: "pdf" | "docx"): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `resumes/${safeUserId}/${randomUUID()}.${extension}`;
}

/** Sanitize download filename for `Content-Disposition` headers. */
export function sanitizeDownloadFileName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? "resume";
  const cleaned = baseName
    .replace(/[\r\n"\\;]/g, "_")
    .replace(/[^\x20-\x7E]/g, "_")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 140) : "resume";
}

/** Upload a private resume buffer to Cloudflare R2. */
export async function uploadResumeObject(
  key: string,
  buffer: Buffer | Uint8Array,
  contentType: string,
): Promise<void> {
  const { client, bucketName } = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );
}

/** Generate a short-lived presigned download URL for a private R2 resume object. */
export async function getResumeSignedUrl(
  key: string,
  fileName: string,
  expiresInSeconds = 300,
): Promise<string> {
  const { client, bucketName } = getR2Client();
  const safeName = sanitizeDownloadFileName(fileName);
  const encodedName = encodeURIComponent(safeName);

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
    }),
    { expiresIn: expiresInSeconds },
  );
}

/** Delete a private resume object from Cloudflare R2. */
export async function deleteResumeObject(key: string): Promise<void> {
  const { client, bucketName } = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );
}
