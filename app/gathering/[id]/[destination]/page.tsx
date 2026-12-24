import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { punePhotos } from "@/lib/reference-photos";
import { findCity } from "@/lib/cities";
import { adminDb, dbResult } from "@/server/production/config";
import { seed } from "@/lib/domain";
import { isDemoMode } from "@/lib/mode";
import OpenGathering from "@/components/events/OpenGathering";

type Params = { id: string; destination: string };
const base = (process.env.MEHFIL_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000"))
  .replace(/\/$/, "");

export const dynamicParams = true;

export function generateStaticParams() {
  return isDemoMode()
    ? seed.events.flatMap((event) => ["event", "room"].map((destination) => ({ id: event.id, destination })))
    : [];
}

async function findEvent(id: string) {
  if (isDemoMode()) {
    return seed.events.find((event) => event.id === id);
  }
  try {
    const { data, error } = await adminDb().from("events")
      .select("*").eq("id", id).eq("status", "published").maybeSingle();
    const row = dbResult({ data, error });
    return row ? (await import("@/server/db/mappers")).dbEventToDomain(row) : undefined;
  } catch {
    return undefined;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id, destination } = await params;
  const event = await findEvent(id);
  if (!event || !["event", "room"].includes(destination)) return {};
  const title = `${event.title} | Mehfil`;
  const description = `${event.category} · ${event.area}${event.city ? `, ${event.city}${findCity(event.city) ? `, ${findCity(event.city)!.state}` : ""}` : ""}, India · ${event.priceInr ? `Rs ${event.priceInr} per person, pay at venue` : "Free gathering"}. ${destination === "room" ? "The room is for the host and approved guests." : event.joinMode === "open" ? "Open to all. Join instantly while places remain." : "Request a place to join."}`;
  const image =
    punePhotos[event.id]?.file ||
    (event.symbol === "dice"
      ? "board-games"
      : event.symbol === "record"
        ? "vinyl"
        : "park");
  const url = `${base}/gathering/${id}/${destination}/`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      images: [
        {
          url: `${base}/share/${image}.jpg`,
          width: 1200,
          height: 630,
          alt: `${event.title} gathering cover`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${base}/share/${image}.jpg`],
    },
  };
}

export default async function GatheringPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id, destination } = await params;
  if (!["event", "room"].includes(destination)) notFound();
  const event = await findEvent(id);
  if (!event) notFound();
  const href = `/#${new URLSearchParams({ view: destination, event: id })}`;
  return <OpenGathering href={href} />;
}
