import type { Session } from "next-auth";
import { auth } from "@/auth";
import { isAuthConfigured } from "@/lib/env";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { sanitizeCallbackUrl } from "@/lib/redirect";

export { sanitizeCallbackUrl };

export interface AuthenticatedSession extends Session {
  user: Session["user"] & {
    id: string;
  };
}

/**
 * Require a valid authenticated session with a verified user ID.
 * Throws 401 UnauthorizedError when unauthenticated.
 */
export async function requireSession(): Promise<AuthenticatedSession> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UnauthorizedError("Authentication required");
  }
  return session as AuthenticatedSession;
}

/**
 * Read the current session safely for public routes and layout chrome.
 * Returns null when unauthenticated or when Auth env vars are not yet configured.
 */
export async function getOptionalSession(): Promise<Session | null> {
  if (!isAuthConfigured()) {
    return null;
  }
  try {
    return await auth();
  } catch {
    return null;
  }
}

/**
 * Enforce strict resource ownership on server-side routes and actions.
 * Throws 403 ForbiddenError on cross-user access or missing owner.
 */
export function assertOwnership(
  resourceUserId: string | null | undefined,
  sessionUserId: string,
): void {
  if (!resourceUserId || !sessionUserId || resourceUserId !== sessionUserId) {
    throw new ForbiddenError("You do not have permission to access this resource");
  }
}
