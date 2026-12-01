import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { ResumesManager } from "@/components/resumes/resumes-manager";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { isR2Configured } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { listUserResumes } from "@/lib/resumes";

export const metadata: Metadata = {
  title: "Resumes",
  description:
    "Upload and manage private PDF/DOCX resume versions, extracted IT skills, and your default JobPulse matching resume.",
};

async function ResumesContent() {
  await connection();

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin?callbackUrl=%2Fresumes");
  }

  let resumes;
  try {
    resumes = await listUserResumes(session.user.id);
  } catch (error) {
    if (error instanceof NotFoundError) {
      redirect("/signin?callbackUrl=%2Fresumes&error=SessionRequired");
    }
    throw error;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
              Private Cloudflare R2 · Deterministic Parsing
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#202124]">
              Resume Library
            </h1>
            <p className="mt-1 text-sm text-[#5F6368]">
              Maintain multiple named resume versions, inspect extracted canonical skills, and
              choose a default resume for matching.
            </p>
          </div>
        </div>
      </div>

      <ResumesManager initialResumes={resumes} r2Configured={isR2Configured()} />
    </div>
  );
}

export default function ResumesPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <ResumesContent />
      </Suspense>
    </main>
  );
}
