import { JobsListSkeleton, KpiGridSkeleton } from "@/components/ui/m3-skeletons";

export default function HomeLoading() {
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <KpiGridSkeleton />
      <JobsListSkeleton />
    </main>
  );
}
