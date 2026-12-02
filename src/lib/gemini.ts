import type { z } from "zod";
import { getGeminiEnv, isGeminiConfigured } from "@/lib/env";
import { logger } from "@/lib/logger";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_TIMEOUT_MS = 15000;

export type GeminiJsonResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: "UNCONFIGURED" | "RATE_LIMITED" | "TIMEOUT" | "UPSTREAM_ERROR";
      message: string;
    };

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

async function postGeminiGenerateContent(
  model: string,
  apiKey: string,
  prompt: string,
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });
}

/**
 * Shared Gemini JSON helper with 15s timeout, strict Zod validation, and automatic
 * 404 fallback to `DEFAULT_GEMINI_MODEL` when a deprecated model is still set in env.
 */
export async function callGeminiJson<TSchema extends z.ZodTypeAny>(params: {
  prompt: string;
  schema: TSchema;
  featureLabel: string;
  unconfiguredMessage: string;
  unavailableMessage: string;
}): Promise<GeminiJsonResult<z.infer<TSchema>>> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      code: "UNCONFIGURED",
      message: params.unconfiguredMessage,
    };
  }

  const { GEMINI_API_KEY, GEMINI_MODEL } = getGeminiEnv();

  try {
    let activeModel = GEMINI_MODEL;
    let response = await postGeminiGenerateContent(activeModel, GEMINI_API_KEY, params.prompt);

    if (response.status === 404 && activeModel !== DEFAULT_GEMINI_MODEL) {
      logger.warn(`${params.featureLabel} model returned 404; retrying with fallback model`, {
        configuredModel: activeModel,
        fallbackModel: DEFAULT_GEMINI_MODEL,
      });
      activeModel = DEFAULT_GEMINI_MODEL;
      response = await postGeminiGenerateContent(activeModel, GEMINI_API_KEY, params.prompt);
    }

    if (response.status === 429) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: "AI provider is temporarily rate-limited. Please try again shortly.",
      };
    }

    if (!response.ok) {
      logger.warn(`${params.featureLabel} returned non-OK status`, {
        status: response.status,
        model: activeModel,
      });
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: params.unavailableMessage,
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: params.unavailableMessage,
      };
    }

    const parsedJson = JSON.parse(stripJsonCodeFence(rawText)) as unknown;
    const validated = params.schema.safeParse(parsedJson);
    if (!validated.success) {
      logger.warn(`${params.featureLabel} failed strict Zod schema validation`, {
        issues: validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      });
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: params.unavailableMessage,
      };
    }

    return {
      ok: true,
      data: validated.data,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return {
        ok: false,
        code: "TIMEOUT",
        message: `${params.featureLabel} timed out. Please try again in a moment.`,
      };
    }

    logger.warn(`${params.featureLabel} request failed`, { err: error });
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: params.unavailableMessage,
    };
  }
}
