import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { logger } from "@/lib/logger";

export interface AppErrorOptions {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  expose?: boolean;
  cause?: unknown;
}

/** Base application error carrying HTTP status, machine code, and safe exposure control. */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly expose: boolean;

  constructor({
    statusCode,
    code,
    message,
    details,
    expose = statusCode < 500,
    cause,
  }: AppErrorOptions) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.expose = expose;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details?: unknown) {
    super({ statusCode: 400, code: "BAD_REQUEST", message, details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super({ statusCode: 401, code: "UNAUTHORIZED", message });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to access this resource") {
    super({ statusCode: 403, code: "FORBIDDEN", message });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super({ statusCode: 404, code: "NOT_FOUND", message });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists", details?: unknown) {
    super({ statusCode: 409, code: "CONFLICT", message, details });
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: unknown) {
    super({ statusCode: 422, code: "VALIDATION_ERROR", message, details });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests") {
    super({ statusCode: 429, code: "RATE_LIMIT_EXCEEDED", message });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable", details?: unknown, cause?: unknown) {
    super({
      statusCode: 503,
      code: "SERVICE_UNAVAILABLE",
      message,
      details,
      expose: true,
      cause,
    });
  }
}

function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): AppError {
  switch (error.code) {
    case "P2002":
      return new ConflictError("A record with these unique values already exists", {
        target: error.meta?.target,
      });
    case "P2025":
      return new NotFoundError("Requested record was not found");
    case "P2003":
      return new BadRequestError("Invalid reference to related record", {
        field: error.meta?.field_name,
      });
    default:
      return new AppError({
        statusCode: 500,
        code: "DATABASE_ERROR",
        message: "A database error occurred",
        expose: false,
        cause: error,
      });
  }
}

/** Normalize unknown thrown values into a structured AppError. */
export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof ZodError) {
    return new ValidationError(
      "Request validation failed",
      error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return mapPrismaError(error);
  }

  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return new ServiceUnavailableError("Database connection unavailable", undefined, error);
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return new BadRequestError("Invalid database query parameters");
  }

  return new AppError({
    statusCode: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "An unexpected internal error occurred",
    expose: false,
    cause: error,
  });
}

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}

/** Convert an error into a consistent JSON NextResponse and emit a structured log. */
export function errorResponse(error: unknown, requestId?: string): NextResponse<ErrorPayload> {
  const normalized = normalizeError(error);

  const logMeta = {
    requestId,
    code: normalized.code,
    statusCode: normalized.statusCode,
    err: normalized.cause ?? error,
  };

  if (normalized.statusCode >= 500) {
    logger.error(normalized.message, logMeta);
  } else {
    logger.warn(normalized.message, logMeta);
  }

  const body: ErrorPayload = {
    error: {
      code: normalized.code,
      message: normalized.expose ? normalized.message : "An unexpected internal error occurred",
      ...(requestId ? { requestId } : {}),
      ...(normalized.expose && normalized.details !== undefined
        ? { details: normalized.details }
        : {}),
    },
  };

  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (requestId) {
    headers.set("X-Request-Id", requestId);
  }

  return NextResponse.json(body, { status: normalized.statusCode, headers });
}

export type RouteContext<TParams = Record<string, string>> = {
  params: Promise<TParams>;
};

export type RouteHandler<TParams = Record<string, string>> = (
  request: NextRequest,
  context: RouteContext<TParams>,
) => Promise<Response> | Response;

/**
 * Wrap a Next.js App Router handler with centralized request ID propagation
 * and structured error responses.
 */
export function withErrorHandler<TParams = Record<string, string>>(
  handler: RouteHandler<TParams>,
): RouteHandler<TParams> {
  return async (request, context) => {
    const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
    try {
      const response = await handler(request, context);
      response.headers.set("X-Request-Id", requestId);
      return response;
    } catch (error) {
      return errorResponse(error, requestId);
    }
  };
}
