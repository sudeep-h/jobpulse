import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { RoadmapList } from "@/components/roadmaps/roadmap-list";
import { SkillRoiCard } from "@/components/roadmaps/skill-roi-card";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { NotFoundError } from "@/lib/errors";
import { computeSkillRoiReport } from "@/lib/matching/skill-roi";
import { listUserRoadmaps } from "@/lib/roadmaps/service";

export const metadata: Metadata = {
  title: "Learning Roadmaps & Skill ROI",
  description:
    "Discover the highest-ROI skills for your resume across live Indian IT roles and track personalized learning roadmaps.",
};

async function RoadmapsContent() {
  await connection();

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin?callbackUrl=%2Froadmaps");
  }

  let roiReport;
  let roadmaps;
  try {
    [roiReport, roadmaps] = await Promise.all([
      computeSkillRoiReport(session.user.id),
      listUserRoadmaps(session.user.id),
    ]);
  } catch (error) {
    if (error instanceof NotFoundError) {
      redirect("/signin?callbackUrl=%2Froadmaps&error=SessionRequired");
    }
    throw error;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#202124]">
            Learning Roadmaps &amp; Skill ROI
          </h1>
          <p className="mt-1 text-sm text-[#5F6368]">
            Simulate which missing skills unlock the most 75%+ strong matches, then execute
            prioritized study plans with transferable bridges.
          </p>
        </div>
      </div>

      <SkillRoiCard initialReport={roiReport} />
      <RoadmapList initialRoadmaps={roadmaps} />
    </div>
  );
}

export default function RoadmapsPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <RoadmapsContent />
      </Suspense>
    </main>
  );
}
