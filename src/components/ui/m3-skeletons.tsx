export function KpiGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-pulse">
      {[1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className="h-28 rounded-2xl border border-[#DADCE0] bg-white p-5"
        >
          <div className="h-3 w-24 rounded bg-[#F1F3F4]" />
          <div className="mt-4 h-7 w-20 rounded bg-[#E8F0FE]" />
          <div className="mt-3 h-3 w-32 rounded bg-[#F1F3F4]" />
        </div>
      ))}
    </div>
  );
}

export function JobsListSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-24 rounded-2xl border border-[#DADCE0] bg-white p-4" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-52 rounded-2xl border border-[#DADCE0] bg-white p-5"
          >
            <div className="h-5 w-64 rounded bg-[#E8F0FE]" />
            <div className="mt-2 h-3 w-40 rounded bg-[#F1F3F4]" />
            <div className="mt-4 flex gap-2">
              <div className="h-5 w-16 rounded-md bg-[#F1F3F4]" />
              <div className="h-5 w-20 rounded-md bg-[#F1F3F4]" />
              <div className="h-5 w-24 rounded-md bg-[#F1F3F4]" />
            </div>
            <div className="mt-3 flex gap-2">
              <div className="h-5 w-14 rounded-md bg-[#E6F4EA]" />
              <div className="h-5 w-16 rounded-md bg-[#E6F4EA]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CompaniesGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 animate-pulse">
      {[1, 2, 3, 4, 5, 6].map((item) => (
        <div
          key={item}
          className="h-44 rounded-2xl border border-[#DADCE0] bg-white p-6"
        >
          <div className="h-5 w-36 rounded bg-[#E8F0FE]" />
          <div className="mt-3 h-3 w-28 rounded bg-[#F1F3F4]" />
          <div className="mt-6 flex gap-2">
            <div className="h-6 w-16 rounded-full bg-[#F1F3F4]" />
            <div className="h-6 w-20 rounded-full bg-[#F1F3F4]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-44 rounded-2xl border border-[#DADCE0] bg-white p-6" />
      <div className="h-96 rounded-2xl border border-[#DADCE0] bg-white p-6" />
    </div>
  );
}
