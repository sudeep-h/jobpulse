"use client";

import Image from "next/image";
import { useState } from "react";

const ALLOWED_IMAGE_HOSTS = new Set(["lh3.googleusercontent.com"]);

function getUserInitials(name?: string | null, email?: string | null): string {
  const source = (name ?? email ?? "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function isNextImageConfiguredHost(src: string): boolean {
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:" && ALLOWED_IMAGE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export interface UserAvatarProps {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  /** Pixel dimension used for both width and height. Defaults to 28. */
  size?: number;
  className?: string;
  fallbackClassName?: string;
}

/**
 * Resilient user avatar with automatic initials fallback when image loading fails
 * or when an external avatar host is not configured for Next.js image optimization.
 */
export function UserAvatar({
  name,
  email,
  image,
  size = 28,
  className = "h-7 w-7 rounded-full object-cover",
  fallbackClassName = "flex h-7 w-7 items-center justify-center rounded-full bg-[#E8F0FE] text-xs font-semibold text-[#1967D2]",
}: UserAvatarProps) {
  const [imageError, setImageError] = useState(false);

  if (image && !imageError && isNextImageConfiguredHost(image)) {
    return (
      <Image
        src={image}
        alt={name ?? "User avatar"}
        width={size}
        height={size}
        className={className}
        referrerPolicy="no-referrer"
        onError={() => setImageError(true)}
      />
    );
  }

  return <span className={fallbackClassName}>{getUserInitials(name, email)}</span>;
}
