import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { ProfileForm } from "@/components/profile/profile-form";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { getOrCreateUserProfile } from "@/lib/profile";

export const metadata: Metadata = {
  title: "Profile",
  description:
    "Manage your JobPulse career headline, years of experience, preferred locations, work modes, and target roles.",
};

async function ProfileContent() {
  await connection();

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin?callbackUrl=%2Fprofile");
  }

  const profileData = await getOrCreateUserProfile(session.user.id);
  const { user } = profileData;
  const initials = (user.name ?? user.email).trim().slice(0, 2).toUpperCase();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {user.image ? (
              <Image
                src={user.image}
                alt={user.name ?? "User avatar"}
                width={56}
                height={56}
                className="h-14 w-14 rounded-full border border-[#DADCE0] object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F0FE] text-lg font-semibold text-[#1967D2]">
                {initials}
              </span>
            )}
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[#202124]">
                {user.name ?? "JobPulse Member"}
              </h1>
              <p className="text-sm text-[#5F6368]">{user.email}</p>
            </div>
          </div>

          <span className="inline-flex w-fit items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
            Google Verified Account
          </span>
        </div>
      </div>

      <ProfileForm initialData={profileData} />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <ProfileContent />
      </Suspense>
    </main>
  );
}
