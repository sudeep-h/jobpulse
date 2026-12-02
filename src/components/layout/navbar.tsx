"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/ui/brand-logo";
import { UserAvatar } from "@/components/ui/user-avatar";

export interface NavbarUser {
  id?: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/companies", label: "Companies" },
  { href: "/intelligence", label: "Intelligence" },
];

function DesktopNavLinks({ isAuthenticated }: { isAuthenticated: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const items = isAuthenticated
    ? [
        ...NAV_ITEMS,
        { href: "/resumes", label: "Resumes" },
        { href: "/roadmaps", label: "Roadmaps" },
        { href: "/applications", label: "Applications" },
      ]
    : NAV_ITEMS;

  return (
    <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
      {items.map((item) => {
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

function MobileNavLinks({
  isAuthenticated,
  onNavigate,
}: {
  isAuthenticated: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const items = isAuthenticated
    ? [
        ...NAV_ITEMS,
        { href: "/resumes", label: "Resumes" },
        { href: "/roadmaps", label: "Roadmaps" },
        { href: "/applications", label: "Applications" },
        { href: "/profile", label: "Profile" },
      ]
    : NAV_ITEMS;

  return (
    <>
      {items.map((item) => {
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

export function Navbar({ user = null }: { user?: NavbarUser | null }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [accountMenuOpen]);

  const displayName = user?.name ?? user?.email ?? "Account";

  return (
    <header className="sticky top-0 z-30 border-b border-[#DADCE0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            aria-label="JobPulse home"
            className="inline-flex items-center transition-opacity hover:opacity-90"
          >
            <BrandLogo size="md" />
          </Link>

          <Suspense fallback={<DesktopNavFallback />}>
            <DesktopNavLinks isAuthenticated={Boolean(user)} />
          </Suspense>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <div ref={menuContainerRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Open user account menu"
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-[#DADCE0] bg-white py-1 pl-1.5 pr-3 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
              >
                <UserAvatar name={user.name} email={user.email} image={user.image} />
                <span className="max-w-[140px] truncate">{displayName}</span>
                <svg
                  className={`h-4 w-4 text-[#5F6368] transition-transform ${
                    accountMenuOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account actions"
                  className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#DADCE0] bg-white p-2 shadow-lg"
                >
                  <div className="flex items-center gap-3 border-b border-[#DADCE0] px-3 py-2.5">
                    <UserAvatar name={user.name} email={user.email} image={user.image} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#202124]">
                        {user.name ?? "JobPulse User"}
                      </p>
                      {user.email && (
                        <p className="truncate text-xs text-[#5F6368]">{user.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-col gap-0.5">
                    <Link
                      href="/resumes"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium text-[#202124] transition-colors hover:bg-[#E8F0FE] hover:text-[#1967D2]"
                    >
                      Resumes
                    </Link>

                    <Link
                      href="/roadmaps"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium text-[#202124] transition-colors hover:bg-[#E8F0FE] hover:text-[#1967D2]"
                    >
                      Roadmaps
                    </Link>

                    <Link
                      href="/applications"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium text-[#202124] transition-colors hover:bg-[#E8F0FE] hover:text-[#1967D2]"
                    >
                      Applications
                    </Link>

                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium text-[#202124] transition-colors hover:bg-[#E8F0FE] hover:text-[#1967D2]"
                    >
                      Profile
                    </Link>

                    <form action={signOutAction}>
                      <button
                        type="submit"
                        role="menuitem"
                        className="w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm font-medium text-[#C5221F] transition-colors hover:bg-[#FCE8E6]"
                      >
                        Sign Out
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/signin"
              className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-[#DADCE0] p-2 text-[#5F6368] hover:bg-[#F1F3F4] md:hidden"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {mobileOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#DADCE0] bg-white px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <Suspense fallback={null}>
              <MobileNavLinks
                isAuthenticated={Boolean(user)}
                onNavigate={() => setMobileOpen(false)}
              />
            </Suspense>

            {user ? (
              <div className="mt-2 rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3">
                <div className="flex items-center gap-2.5">
                  <UserAvatar name={user.name} email={user.email} image={user.image} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#202124]">
                      {user.name ?? "JobPulse User"}
                    </p>
                    {user.email && (
                      <p className="truncate text-xs text-[#5F6368]">{user.email}</p>
                    )}
                  </div>
                </div>
                <form action={signOutAction} className="mt-3">
                  <button
                    type="submit"
                    className="w-full cursor-pointer rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-sm font-medium text-[#C5221F] hover:bg-[#FCE8E6]"
                  >
                    Sign Out
                  </button>
                </form>
              </div>
            ) : (
              <Link
                href="/signin"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1557B0]"
              >
                Sign In
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
