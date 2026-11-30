import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";

export default function ProfileLoading() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <DetailPageSkeleton />
    </main>
  );
}
