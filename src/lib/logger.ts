export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogContext = Record<string, unknown>;

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /^(password|pass|secret|token|authorization|cookie|set-cookie|apikey|api_key|access_key|secret_access_key|database_url|direct_url)$/i;

function resolveConfiguredLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.toLowerCase();
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") {
    return raw;
  }
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

function serializeError(err: Error): Record<string, unknown> {
  const serialized: Record<string, unknown> = {
    name: err.name,
    message: err.message,
  };

  if ("code" in err && typeof err.code === "string") {
    serialized.code = err.code;
  }

  if (process.env.NODE_ENV !== "production" && err.stack) {
    serialized.stack = err.stack;
  }

  return serialized;
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (depth > 5) {
    return "[Truncated]";
  }
  if (value instanceof Error) {
    return serializeError(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : sanitizeValue(entry, depth + 1);
    }
    return output;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  return value;
}

function writeLog(level: LogLevel, message: string, context?: LogContext): void {
  const activeLevel = resolveConfiguredLevel();
  if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[activeLevel]) {
    return;
  }

  const sanitizedContext =
    context && Object.keys(context).length > 0
      ? (sanitizeValue(context) as Record<string, unknown>)
      : {};

  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: "jobpulse",
    environment: process.env.NODE_ENV ?? "development",
    message,
    ...sanitizedContext,
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export interface Logger {
  debug: (message: string, context?: LogContext) => void;
  info: (message: string, context?: LogContext) => void;
  warn: (message: string, context?: LogContext) => void;
  error: (message: string, context?: LogContext) => void;
  child: (bindings: LogContext) => Logger;
}

/** Create a structured JSON logger with optional bound context fields. */
export function createLogger(bindings: LogContext = {}): Logger {
  const merge = (context?: LogContext): LogContext =>
    context ? { ...bindings, ...context } : { ...bindings };

  return {
    debug: (message, context) => writeLog("debug", message, merge(context)),
    info: (message, context) => writeLog("info", message, merge(context)),
    warn: (message, context) => writeLog("warn", message, merge(context)),
    error: (message, context) => writeLog("error", message, merge(context)),
    child: (extraBindings) => createLogger({ ...bindings, ...extraBindings }),
  };
}

/** Default application-wide structured JSON logger. */
export const logger = createLogger();
