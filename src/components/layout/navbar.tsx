"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/companies", label: "Companies" },
];

function DesktopNavLinks() {
  const pathname = usePathname();
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-[#E8F0FE] text-[#1967D2]"
                : "text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function DesktopNavFallback() {
  return (
    <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="rounded-full px-4 py-1.5 text-sm font-medium text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function MobileNavLinks({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`rounded-xl px-4 py-2.5 text-sm font-medium ${
              active
                ? "bg-[#E8F0FE] text-[#1967D2]"
                : "text-[#5F6368] hover:bg-[#F1F3F4]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-[#DADCE0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#1A73E8] font-bold text-base transition-colors group-hover:bg-[#D2E3FC]">
              JP
            </span>
            <div>
              <span className="block text-lg font-semibold tracking-tight text-[#202124]">
                JobPulse
              </span>
              <span className="block text-[11px] leading-none text-[#5F6368]">
                India IT Intelligence
              </span>
            </div>
          </Link>

          <Suspense fallback={<DesktopNavFallback />}>
            <DesktopNavLinks />
          </Suspense>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/signin"
            className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
          >
            Sign In
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-[#DADCE0] p-2 text-[#5F6368] hover:bg-[#F1F3F4] md:hidden"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {mobileOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#DADCE0] bg-white px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <Suspense fallback={null}>
              <MobileNavLinks onNavigate={() => setMobileOpen(false)} />
            </Suspense>
            <Link
              href="/signin"
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1557B0]"
            >
              Sign In
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
