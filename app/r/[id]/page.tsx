import type { Metadata } from "next";
import LiveApp from "@/components/live/LiveApp";
import { coverPhoto } from "@/lib/cover-photos";
import { adminDb, dbResult } from "@/server/production/config";

export async function generateMetadata({ params }: PageProps<"/r/[id]">): Promise<Metadata> {
  const { id } = await params;
  const base = (process.env.MEHFIL_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")).replace(/\/$/, "");
  const url = `${base}/r/${encodeURIComponent(id)}`;
  try {
    const result = await adminDb().from("events").select("title,category,area,city,status,photo_url").eq("id", id).maybeSingle();
    const event = dbResult(result);
    if (event?.status === "published") {
      const title = `${event.title} | Mehfil`;
      const description = `${event.category} meetup in ${event.area}${event.city ? `, ${event.city}` : ""}. View the details and request a place on Mehfil.`;
      // The cover photo becomes the preview image in WhatsApp, iMessage and social apps.
      const images = [{ url: event.photo_url || `${base}${coverPhoto(event).small}`, alt: event.title }];
      return {
        title, description, alternates: { canonical: url },
        openGraph: { title, description, url, type: "website", siteName: "Mehfil", images },
        twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
      };
    }
  } catch { /* Keep a generic preview if the database is temporarily unavailable. */ }
  return { title: "Meetup invitation | Mehfil", description: "Discover a meetup on Mehfil.", alternates: { canonical: url } };
}

export default async function InvitePage({ params }: PageProps<"/r/[id]">) {
  const { id } = await params;
  return <LiveApp initialView="event" initialId={id} />;
}
