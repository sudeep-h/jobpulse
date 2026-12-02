import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTx, mockComputeBatchJobMatches } = vi.hoisted(() => {
  const tx = {
    application: {
      create: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    applicationStatusHistory: {
      create: vi.fn(),
    },
  };

  return {
    mockTx: tx,
    mockPrisma: {
      user: {
        findUnique: vi.fn(),
      },
      job: {
        findUnique: vi.fn(),
      },
      resumeVersion: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      resumeJobMatch: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      application: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    mockComputeBatchJobMatches: vi.fn(),
  };
});

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

vi.mock("@/lib/matching/service", () => ({
  computeBatchJobMatches: mockComputeBatchJobMatches,
}));

import { ForbiddenError } from "@/lib/errors";
import { computeApplicationStats } from "@/lib/applications/mapper";
import {
  createOrGetApplication,
  getApplicationById,
  updateApplication,
} from "@/lib/applications/service";

function makeApplicationRow(overrides: Record<string, unknown> = {}) {
  const now = new Date("2026-12-02T10:00:00.000Z");
  return {
    id: "app-1",
    userId: "user-1",
    jobId: "job-1",
    resumeId: "res-1",
    resumeVersionId: "rv-1",
    status: "SAVED",
    matchScore: 84,
    appliedAt: null,
    interviewAt: null,
    nextFollowUpAt: null,
    notes: null,
    createdAt: now,
    updatedAt: now,
    job: {
      id: "job-1",
      title: "Senior Backend Engineer",
      locationRaw: "Bengaluru, India",
      workMode: "HYBRID",
      applyUrl: "https://boards.greenhouse.io/acme/jobs/1",
      jobUrl: "https://boards.greenhouse.io/acme/jobs/1",
      company: {
        name: "Acme India",
        slug: "acme-india",
        careersUrl: "https://acme.example.com/careers",
      },
    },
    resumeVersion: {
      id: "rv-1",
      label: "Backend Resume",
    },
    statusHistory: [
      {
        id: "ev-1",
        applicationId: "app-1",
        userId: "user-1",
        fromStatus: null,
        toStatus: "SAVED",
        note: "Added to tracker",
        changedAt: now,
      },
    ],
    ...overrides,
  };
}

describe("Applications Domain Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-1" });
    mockPrisma.resumeVersion.findMany.mockResolvedValue([
      { id: "rv-1", label: "Backend Resume", isDefault: true },
    ]);
    mockPrisma.resumeJobMatch.findMany.mockResolvedValue([]);
    mockComputeBatchJobMatches.mockResolvedValue({ resumeId: "rv-1", matches: [] });
  });

  it("tracks a job idempotently on (userId, jobId) and appends initial audit event", async () => {
    mockPrisma.job.findUnique.mockResolvedValue({ id: "job-1" });
    mockPrisma.application.findUnique.mockResolvedValueOnce(null);
    mockPrisma.resumeVersion.findFirst.mockResolvedValue({ id: "rv-1", resumeId: "res-1" });
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue({ score: 84 });

    const createdRow = makeApplicationRow();
    mockTx.application.create.mockResolvedValue(createdRow);

    const first = await createOrGetApplication("user-1", { jobId: "job-1" });
    expect(first.created).toBe(true);
    expect(first.application.stage).toBe("SAVED");
    expect(first.application.events).toHaveLength(1);
    expect(first.application.events[0].toStage).toBe("SAVED");
    expect(first.application.events[0].note).toBe("Added to tracker");

    // Second call returns existing record without creating a duplicate
    mockPrisma.application.findUnique.mockResolvedValueOnce(createdRow);
    const second = await createOrGetApplication("user-1", { jobId: "job-1" });
    expect(second.created).toBe(false);
    expect(second.application.id).toBe("app-1");
    expect(mockTx.application.create).toHaveBeenCalledTimes(1);
  });

  it("atomically appends immutable status event and auto-sets appliedAt on first APPLIED transition", async () => {
    const existingRow = makeApplicationRow({ status: "SAVED", appliedAt: null });
    mockPrisma.application.findUnique.mockResolvedValue(existingRow);

    const appliedAt = new Date("2026-12-02T12:00:00.000Z");
    const updatedWithHistory = makeApplicationRow({
      status: "APPLIED",
      appliedAt,
      statusHistory: [
        {
          id: "ev-2",
          applicationId: "app-1",
          userId: "user-1",
          fromStatus: "SAVED",
          toStatus: "APPLIED",
          note: "Submitted via Greenhouse",
          changedAt: appliedAt,
        },
        ...existingRow.statusHistory,
      ],
    });

    mockTx.application.update.mockResolvedValue(updatedWithHistory);
    mockTx.applicationStatusHistory.create.mockResolvedValue({});
    mockTx.application.findUniqueOrThrow.mockResolvedValue(updatedWithHistory);

    const result = await updateApplication("user-1", "app-1", {
      stage: "APPLIED",
      eventNote: "Submitted via Greenhouse",
    });

    expect(mockTx.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "app-1" },
        data: expect.objectContaining({
          status: "APPLIED",
          appliedAt: expect.any(Date),
        }),
      }),
    );
    expect(mockTx.applicationStatusHistory.create).toHaveBeenCalledWith({
      data: {
        applicationId: "app-1",
        userId: "user-1",
        fromStatus: "SAVED",
        toStatus: "APPLIED",
        note: "Submitted via Greenhouse",
      },
    });
    expect(result.stage).toBe("APPLIED");
    expect(result.appliedAt).not.toBeNull();
    expect(result.events).toHaveLength(2);
    expect(result.events[0].fromStage).toBe("SAVED");
    expect(result.events[0].toStage).toBe("APPLIED");
  });

  it("rejects cross-user access on getApplicationById and updateApplication", async () => {
    mockPrisma.application.findUnique.mockResolvedValue(
      makeApplicationRow({ userId: "user-victim" }),
    );

    await expect(getApplicationById("user-attacker", "app-1")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      updateApplication("user-attacker", "app-1", { stage: "APPLIED" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("computes pipeline stats, upcoming interviews, overdue follow-ups, and responseRatePercent accurately", () => {
    const now = new Date("2026-12-02T12:00:00.000Z");
    const rows = [
      // 1. Saved (excluded from submitted denominator, included in activeCount)
      makeApplicationRow({ id: "a1", status: "SAVED", appliedAt: null }),
      // 2. Applied with overdue follow-up
      makeApplicationRow({
        id: "a2",
        status: "APPLIED",
        appliedAt: new Date("2026-11-28T10:00:00.000Z"),
        nextFollowUpAt: new Date("2026-12-01T10:00:00.000Z"),
      }),
      // 3. Interviewing with future interviewAt (counts as Screening+ & upcoming interview)
      makeApplicationRow({
        id: "a3",
        status: "INTERVIEWING",
        appliedAt: new Date("2026-11-25T10:00:00.000Z"),
        interviewAt: new Date("2026-12-05T10:00:00.000Z"),
      }),
      // 4. Rejected after reaching SCREENING in history (counts in Screening+ response rate, not active)
      makeApplicationRow({
        id: "a4",
        status: "REJECTED",
        appliedAt: new Date("2026-11-20T10:00:00.000Z"),
        statusHistory: [
          {
            id: "e-rej",
            applicationId: "a4",
            userId: "user-1",
            fromStatus: "SCREENING",
            toStatus: "REJECTED",
            note: null,
            changedAt: new Date("2026-11-30T10:00:00.000Z"),
          },
          {
            id: "e-scr",
            applicationId: "a4",
            userId: "user-1",
            fromStatus: "APPLIED",
            toStatus: "SCREENING",
            note: null,
            changedAt: new Date("2026-11-24T10:00:00.000Z"),
          },
        ],
      }),
      // 5. Applied, no response yet
      makeApplicationRow({
        id: "a5",
        status: "APPLIED",
        appliedAt: new Date("2026-11-29T10:00:00.000Z"),
      }),
    ] as never;

    const stats = computeApplicationStats(rows, now);

    expect(stats.total).toBe(5);
    expect(stats.byStage.SAVED).toBe(1);
    expect(stats.byStage.APPLIED).toBe(2);
    expect(stats.byStage.INTERVIEW).toBe(1);
    expect(stats.byStage.REJECTED).toBe(1);
    expect(stats.activeCount).toBe(4);
    expect(stats.upcomingInterviewsCount).toBe(1);
    expect(stats.overdueFollowUpsCount).toBe(1);
    // 4 submitted (a2, a3, a4, a5); 2 reached Screening+ (a3, a4) -> 50%
    expect(stats.responseRatePercent).toBe(50);
  });
});
