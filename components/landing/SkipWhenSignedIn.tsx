"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { liveAuth } from "@/lib/api/live";

/** Signed-in people go straight to the gatherings; the landing page is for everyone else. */
export default function SkipWhenSignedIn() {
  const router = useRouter();
  useEffect(() => {
    // Older links point at "/#view=…": hand them to the app with the screen they ask for.
    if (window.location.hash.startsWith("#view=")) { window.location.replace(`/events${window.location.hash}`); return; }
    let active = true;
    try {
      liveAuth().auth.getSession().then(({ data }) => { if (active && data.session) router.replace("/events"); }).catch(() => undefined);
    } catch { /* Not configured: just show the page. */ }
    return () => { active = false; };
  }, [router]);
  return null;
}
