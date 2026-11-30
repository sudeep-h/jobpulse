import { CompaniesGridSkeleton } from "@/components/ui/m3-skeletons";

export default function CompaniesLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <CompaniesGridSkeleton />
    </main>
  );
}
