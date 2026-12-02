import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { ApplicationsWorkspace } from "@/components/applications/applications-workspace";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { listUserApplications } from "@/lib/applications/service";
import { NotFoundError } from "@/lib/errors";

export const metadata: Metadata = {
  title: "Application Tracker",
  description:
    "Track your 7-stage job application pipeline, interview dates, follow-up reminders, immutable status history, and Apply-Ready Kits.",
};

async function ApplicationsContent() {
  await connection();

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin?callbackUrl=%2Fapplications");
  }

  let workspace;
  try {
    workspace = await listUserApplications(session.user.id);
  } catch (error) {
    if (error instanceof NotFoundError) {
      redirect("/signin?callbackUrl=%2Fapplications&error=SessionRequired");
    }
    throw error;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#202124]">
            Application Pipeline Tracker
          </h1>
          <p className="mt-1 text-sm text-[#5F6368]">
            Manage every role across all 7 stages with immutable audit history, interview
            reminders, and evidence-grounded Apply-Ready Kits.
          </p>
        </div>
      </div>

      <ApplicationsWorkspace initialWorkspace={workspace} />
    </div>
  );
}

export default function ApplicationsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <ApplicationsContent />
      </Suspense>
    </main>
  );
}
