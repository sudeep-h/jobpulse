"use client";

import Link from "next/link";

export function ErrorStateCard({
  title = "Unable to load data",
  message = "An unexpected error occurred while loading live ATS records from the database.",
  reset,
}: {
  title?: string;
  message?: string;
  reset?: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-[#DADCE0] bg-white p-8 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FCE8E6] text-[#C5221F]">
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
          />
        </svg>
      </div>
      <h2 className="mt-4 text-lg font-semibold text-[#202124]">{title}</h2>
      <p className="mt-2 text-sm text-[#5F6368]">{message}</p>
      <div className="mt-6 flex items-center justify-center gap-3">
        {reset && (
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1557B0]"
          >
            Try again
          </button>
        )}
        <Link
          href="/"
          className="rounded-full border border-[#DADCE0] bg-white px-5 py-2 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
