const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const PROTOCOL_RELATIVE_ENCODED_RE = /^\/(%2f|%5c)/i;

/**
 * Sanitize redirect/callback URLs to allow only safe relative internal paths starting with `/`.
 * Blocks protocol-relative URLs (`//evil.com`), absolute external URLs (`https://...`),
 * backslashes (`/\evil.com`), control characters, and script URIs (`javascript:...`).
 */
export function sanitizeCallbackUrl(
  url: string | null | undefined,
  fallback = "/",
): string {
  const safeFallback =
    fallback.startsWith("/") && !fallback.startsWith("//") ? fallback : "/";

  if (typeof url !== "string") {
    return safeFallback;
  }

  const trimmed = url.trim();
  if (
    trimmed.length === 0 ||
    CONTROL_CHARS_RE.test(trimmed) ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    PROTOCOL_RELATIVE_ENCODED_RE.test(trimmed)
  ) {
    return safeFallback;
  }

  try {
    const parsed = new URL(trimmed, "https://jobpulse.local");
    if (
      parsed.origin !== "https://jobpulse.local" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return safeFallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return safeFallback;
  }
}
