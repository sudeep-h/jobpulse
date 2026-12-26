import { logger } from "@/lib/logger";

export const DEFAULT_USER_AGENT = "JobPulseBot/1.0 (+https://jobpulse-bay.vercel.app)";
export const DEFAULT_TIMEOUT_MS = 12_000;
export const DEFAULT_MAX_ATTEMPTS = 3; // initial attempt + max 2 retries
export const DEFAULT_BASE_BACKOFF_MS = 500;
export const DEFAULT_MIN_DELAY_MS = 200;

export interface FetchJsonOptions {
  timeoutMs?: number;
  maxAttempts?: number;
  baseBackoffMs?: number;
  userAgent?: string;
  headers?: Record<string, string>;
  throttle?: RequestThrottle | false;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

export interface MapWithConcurrencyOptions {
  delayMs?: number;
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

export function isNotFoundError(error: unknown): boolean {
  return error instanceof HttpRequestError && error.statusCode === 404;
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

/** Parse Retry-After header (seconds or HTTP-date) into bounded milliseconds. */
export function parseRetryAfterMs(headerValue: string | null, nowMs = Date.now()): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), 30_000);
  }

  const parsedDateMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedDateMs)) {
    const deltaMs = Math.max(0, parsedDateMs - nowMs);
    return Math.min(deltaMs, 30_000);
  }

  return null;
}

/**
 * Execute an async mapper across items with bounded concurrency (capped at 3
 * by default for polite ATS detail fetching) and optional spacing delay.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
  options: MapWithConcurrencyOptions = {},
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const safeConcurrency = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  const delayMs = Math.max(0, options.delayMs ?? 0);
  const sleepFn = options.sleepImpl ?? defaultSleep;
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const currentIndex = nextIndex;
      if (currentIndex >= items.length) {
        return;
      }
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
      if (delayMs > 0 && nextIndex < items.length) {
        await sleepFn(delayMs);
      }
    }
  }

  const workers = Array.from({ length: safeConcurrency }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Fetch JSON from a public ATS endpoint with a descriptive User-Agent, 12s timeout,
 * shared rate-limit throttle, Retry-After-aware 429 handling, and exponential backoff
 * (max 2 retries). 404 and other non-429 4xx responses are never retried.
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
  const throttle =
    options.throttle === false
      ? null
      : (options.throttle ?? (options.fetchImpl ? null : sharedThrottle));

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const executeRequest = async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await fetchFn(url, {
            method: "GET",
            headers: {
              Accept: "application/json",
              "User-Agent": userAgent,
              ...options.headers,
            },
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }
      };

      const response = throttle ? await throttle.run(executeRequest) : await executeRequest();

      if (!response.ok) {
        const retryable = isRetryableStatus(response.status);
        const retryAfterMs =
          response.status === 429
            ? parseRetryAfterMs(response.headers.get("retry-after"))
            : null;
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
