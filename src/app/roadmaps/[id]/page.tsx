import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { RoadmapDetail } from "@/components/roadmaps/roadmap-detail";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { assertUserExists, getRoadmapById } from "@/lib/roadmaps/service";

export const metadata: Metadata = {
  title: "Learning Roadmap",
  description:
    "Track prioritized skill modules, transferable bridges, hands-on mini-projects, and curated resources.",
};

type RoadmapDetailPageProps = {
  params: Promise<{ id: string }>;
};

async function RoadmapDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  await connection();

  const [{ id }, session] = await Promise.all([paramsPromise, auth()]);
  const callbackUrl = encodeURIComponent(`/roadmaps/${id}`);

  if (!session?.user?.id) {
    redirect(`/signin?callbackUrl=${callbackUrl}`);
  }

  let roadmap;
  try {
    roadmap = await getRoadmapById(session.user.id, id);
  } catch (error) {
    if (error instanceof NotFoundError) {
      try {
        await assertUserExists(session.user.id);
      } catch (userError) {
        if (userError instanceof NotFoundError) {
          redirect(`/signin?callbackUrl=${callbackUrl}&error=SessionRequired`);
        }
        throw userError;
      }
      notFound();
    }
    if (error instanceof ForbiddenError) {
      notFound();
    }
    throw error;
  }

  return <RoadmapDetail initialRoadmap={roadmap} />;
}

export default function RoadmapDetailPage({ params }: RoadmapDetailPageProps) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <RoadmapDetailContent paramsPromise={params} />
      </Suspense>
    </main>
  );
}
