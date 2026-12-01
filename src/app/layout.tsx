import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { NavbarSession } from "@/components/layout/navbar-session";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

function resolveMetadataBase(): URL {
  const candidate =
    process.env.AUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);

  if (candidate) {
    try {
      return new URL(candidate);
    } catch {
      // Fall back to localhost when an invalid URL is provided at build time.
    }
  }

  return new URL("http://localhost:3000");
}

const SITE_TITLE = "JobPulse — India-First IT Job Market Intelligence";
const SITE_DESCRIPTION =
  "Live verified ATS job discovery, company hiring intelligence, and deterministic skill insights across India IT hubs and remote teams.";

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: SITE_TITLE,
    template: "%s | JobPulse",
  },
  description: SITE_DESCRIPTION,
  icons: {
    icon: [{ url: "/icon.png", type: "image/png" }],
    apple: [{ url: "/icon.png", type: "image/png" }],
    shortcut: "/icon.png",
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: "JobPulse",
    type: "website",
    images: [
      {
        url: "/jobpulse-icon.png",
        width: 512,
        height: 512,
        alt: "JobPulse — India-First IT Job Market Intelligence",
      },
    ],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F8F9FA] text-[#202124]">
        <Suspense fallback={<Navbar user={null} />}>
          <NavbarSession />
        </Suspense>
        <div className="flex-1">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
