import { redirect } from "next/navigation";

/** Intelligence has been consolidated into the main Dashboard (`/`). */
export default function IntelligenceRedirectPage() {
  redirect("/");
}
