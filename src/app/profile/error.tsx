"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function ProfileError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load your profile"
        message="There was a problem loading your JobPulse profile. Please try again."
        reset={reset}
      />
    </main>
  );
}
