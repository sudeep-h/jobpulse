import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";

export default function RoadmapDetailLoading() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <DetailPageSkeleton />
    </main>
  );
}
