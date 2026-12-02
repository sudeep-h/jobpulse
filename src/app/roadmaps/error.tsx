"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function RoadmapsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load learning roadmaps"
        message="There was a problem loading your Skill ROI report and learning roadmaps. Please try again."
        reset={reset}
      />
    </main>
  );
}
