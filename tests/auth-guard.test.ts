import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

import {
  assertOwnership,
  requireSession,
  sanitizeCallbackUrl,
} from "@/lib/auth-guard";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";

describe("auth-guard helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("assertOwnership", () => {
    it("allows access when resourceUserId matches sessionUserId", () => {
      expect(() => assertOwnership("user-1", "user-1")).not.toThrow();
    });

    it("throws ForbiddenError (403) on cross-user access", () => {
      expect(() => assertOwnership("user-2", "user-1")).toThrow(ForbiddenError);
      try {
        assertOwnership("user-2", "user-1");
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenError);
        expect((err as ForbiddenError).statusCode).toBe(403);
      }
    });

    it("throws ForbiddenError (403) when resourceUserId is missing", () => {
      expect(() => assertOwnership(null, "user-1")).toThrow(ForbiddenError);
      expect(() => assertOwnership(undefined, "user-1")).toThrow(ForbiddenError);
      expect(() => assertOwnership("", "user-1")).toThrow(ForbiddenError);
    });
  });

  describe("requireSession", () => {
    it("throws UnauthorizedError (401) when unauthenticated", async () => {
      mockAuth.mockResolvedValueOnce(null);
      await expect(requireSession()).rejects.toThrow(UnauthorizedError);

      mockAuth.mockResolvedValueOnce({ user: { email: "a@example.com" } });
      await expect(requireSession()).rejects.toThrow(UnauthorizedError);
    });

    it("returns session when user.id is present", async () => {
      const session = {
        user: { id: "user-1", email: "dev@example.com", name: "Dev" },
        expires: "2027-01-01T00:00:00.000Z",
      };
      mockAuth.mockResolvedValueOnce(session);

      const result = await requireSession();
      expect(result.user.id).toBe("user-1");
    });
  });

  describe("sanitizeCallbackUrl", () => {
    it("preserves safe relative internal paths and query parameters", () => {
      expect(sanitizeCallbackUrl("/profile")).toBe("/profile");
      expect(sanitizeCallbackUrl("/jobs?city=Bengaluru")).toBe("/jobs?city=Bengaluru");
      expect(sanitizeCallbackUrl("/companies/meesho#openings")).toBe(
        "/companies/meesho#openings",
      );
      expect(sanitizeCallbackUrl("/")).toBe("/");
    });

    it("rejects external URLs", () => {
      expect(sanitizeCallbackUrl("https://evil.com/phish")).toBe("/");
      expect(sanitizeCallbackUrl("http://evil.com")).toBe("/");
      expect(sanitizeCallbackUrl("HTTPS://attacker.example/login", "/profile")).toBe(
        "/profile",
      );
    });

    it("rejects protocol-relative URLs and backslash variants", () => {
      expect(sanitizeCallbackUrl("//evil.com")).toBe("/");
      expect(sanitizeCallbackUrl("//evil.com/profile")).toBe("/");
      expect(sanitizeCallbackUrl("/\\evil.com")).toBe("/");
      expect(sanitizeCallbackUrl("/%2f/evil.com")).toBe("/");
    });

    it("rejects javascript: and data: payloads and malformed values", () => {
      expect(sanitizeCallbackUrl("javascript:alert(1)")).toBe("/");
      expect(sanitizeCallbackUrl("  javascript:alert(document.cookie)")).toBe("/");
      expect(sanitizeCallbackUrl("data:text/html,<script>alert(1)</script>")).toBe("/");
      expect(sanitizeCallbackUrl("/profile\n//evil.com")).toBe("/");
      expect(sanitizeCallbackUrl(null)).toBe("/");
      expect(sanitizeCallbackUrl(undefined)).toBe("/");
      expect(sanitizeCallbackUrl("   ")).toBe("/");
    });
  });
});
