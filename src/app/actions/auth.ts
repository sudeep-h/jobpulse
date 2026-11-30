"use server";

import { signIn, signOut } from "@/auth";
import { getAuthEnv } from "@/lib/env";
import { sanitizeCallbackUrl } from "@/lib/redirect";

export async function signInWithGoogleAction(formData: FormData): Promise<void> {
  getAuthEnv();
  const rawCallbackUrl = formData.get("callbackUrl");
  const candidate = typeof rawCallbackUrl === "string" ? rawCallbackUrl : null;
  let safeRedirect = sanitizeCallbackUrl(candidate, "/profile");
  if (safeRedirect === "/signin" || safeRedirect.startsWith("/signin?")) {
    safeRedirect = "/profile";
  }

  await signIn("google", { redirectTo: safeRedirect });
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}
