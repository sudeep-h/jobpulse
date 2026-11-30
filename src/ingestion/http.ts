import { logger } from "@/lib/logger";

export const DEFAULT_USER_AGENT = "JobPulseBot/1.0 (+https://github.com/sudeep-h/jobpulse)";
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_BASE_BACKOFF_MS = 500;
export const DEFAULT_MIN_DELAY_MS = 200;

export interface FetchJsonOptions {
  timeoutMs?: number;
  maxAttempts?: number;
  baseBackoffMs?: number;
  userAgent?: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

export class HttpRequestError extends Error {
  public readonly statusCode: number | null;
  public readonly url: string;
  public readonly retryable: boolean;

  constructor(message: string, url: string, statusCode: number | null, retryable: boolean) {
    super(message);
    this.name = "HttpRequestError";
    this.url = url;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Simple concurrency & spacing throttle so ATS APIs are never hit in burst storms.
 */
export class RequestThrottle {
  private active = 0;
  private queue: Array<() => void> = [];
  private lastRequestAt = 0;

  constructor(
    private readonly maxConcurrent = 3,
    private readonly minDelayMs = DEFAULT_MIN_DELAY_MS,
    private readonly sleepImpl: (ms: number) => Promise<void> = defaultSleep,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      const now = Date.now();
      const waitMs = Math.max(0, this.lastRequestAt + this.minDelayMs - now);
      if (waitMs > 0) {
        await this.sleepImpl(waitMs);
      }
      this.lastRequestAt = Date.now();
      return await task();
    } finally {
      this.release();
    }
  }

  private async acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
    this.active += 1;
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) {
      next();
    }
  }
}

const sharedThrottle = new RequestThrottle();

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 15_000);
  }
  return null;
}

/**
 * Fetch JSON from a public ATS endpoint with a polite User-Agent, 15s timeout,
 * shared rate-limit throttle, and exponential backoff retries (max 3 attempts).
 */
export async function fetchJsonWithRetry<T = unknown>(
  url: string,
  options: FetchJsonOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const fetchFn = options.fetchImpl ?? fetch;
  const sleepFn = options.sleepImpl ?? defaultSleep;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await sharedThrottle.run(async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await fetchFn(url, {
            method: "GET",
            headers: {
              Accept: "application/json",
              "User-Agent": userAgent,
            },
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }
      });

      if (!response.ok) {
        const retryable = isRetryableStatus(response.status);
        const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
        const err = new HttpRequestError(
          `HTTP ${response.status} ${response.statusText} for ${url}`,
          url,
          response.status,
          retryable,
        );

        if (!retryable || attempt === maxAttempts) {
          throw err;
        }

        const backoffMs = retryAfterMs ?? baseBackoffMs * 2 ** (attempt - 1);
        logger.warn("Retrying ATS HTTP request after retryable status", {
          url,
          attempt,
          status: response.status,
          backoffMs,
        });
        await sleepFn(backoffMs);
        continue;
      }

      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (error instanceof HttpRequestError && !error.retryable) {
        throw error;
      }
      if (attempt === maxAttempts) {
        break;
      }
      const backoffMs = baseBackoffMs * 2 ** (attempt - 1);
      logger.warn("Retrying ATS HTTP request after network/timeout error", {
        url,
        attempt,
        backoffMs,
        err: error,
      });
      await sleepFn(backoffMs);
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new HttpRequestError(`Failed to fetch ${url}`, url, null, true);
}
