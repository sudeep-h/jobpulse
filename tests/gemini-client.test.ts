import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { mockGetGeminiEnv, mockIsGeminiConfigured } = vi.hoisted(() => ({
  mockGetGeminiEnv: vi.fn(),
  mockIsGeminiConfigured: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  getGeminiEnv: mockGetGeminiEnv,
  isGeminiConfigured: mockIsGeminiConfigured,
}));

import { callGeminiJson, DEFAULT_GEMINI_MODEL } from "@/lib/gemini";

const sampleSchema = z.object({
  ok: z.boolean(),
});

describe("callGeminiJson", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockIsGeminiConfigured.mockReturnValue(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("retries with DEFAULT_GEMINI_MODEL when a deprecated env model returns 404", async () => {
    mockGetGeminiEnv.mockReturnValue({
      GEMINI_API_KEY: "test-key",
      GEMINI_MODEL: "gemini-2.5-flash",
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: '```json\n{"ok": true}\n```' }],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await callGeminiJson({
      prompt: "test",
      schema: sampleSchema,
      featureLabel: "Test Gemini",
      unconfiguredMessage: "Unconfigured",
      unavailableMessage: "Unavailable",
    });

    expect(result).toEqual({ ok: true, data: { ok: true } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("models/gemini-2.5-flash:generateContent");
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      `models/${DEFAULT_GEMINI_MODEL}:generateContent`,
    );
  });

  it("returns RATE_LIMITED on 429 and UNCONFIGURED when key is absent", async () => {
    mockIsGeminiConfigured.mockReturnValue(false);
    const unconfigured = await callGeminiJson({
      prompt: "test",
      schema: sampleSchema,
      featureLabel: "Test Gemini",
      unconfiguredMessage: "Unconfigured",
      unavailableMessage: "Unavailable",
    });
    expect(unconfigured).toEqual({
      ok: false,
      code: "UNCONFIGURED",
      message: "Unconfigured",
    });

    mockIsGeminiConfigured.mockReturnValue(true);
    mockGetGeminiEnv.mockReturnValue({
      GEMINI_API_KEY: "test-key",
      GEMINI_MODEL: DEFAULT_GEMINI_MODEL,
    });
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 })) as unknown as typeof fetch;

    const rateLimited = await callGeminiJson({
      prompt: "test",
      schema: sampleSchema,
      featureLabel: "Test Gemini",
      unconfiguredMessage: "Unconfigured",
      unavailableMessage: "Unavailable",
    });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.code).toBe("RATE_LIMITED");
    }
  });
});
