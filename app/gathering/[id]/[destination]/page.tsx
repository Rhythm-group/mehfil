import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { punePhotos } from "../../../../lib/reference-photos";
import { findCity } from "../../../../lib/cities";
import { seed } from "../../../../lib/domain";
import OpenGathering from "./OpenGathering";
type Params = { id: string; destination: string };
const base = "https://events-district-olive.vercel.app";
export const dynamicParams = false;
export function generateStaticParams() {
  return seed.events.flatMap((event) =>
    ["event", "room"].map((destination) => ({ id: event.id, destination })),
  );
}
export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id, destination } = await params;
  const event = seed.events.find((e) => e.id === id);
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
      type: "website",
      siteName: "Mehfil",
      images: [
        {
          url: `${base}/share/${image}.jpg`,
          width: 1200,
          height: 630,
          alt: `${event.category} gathering`,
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
  const event = seed.events.find((e) => e.id === id);
  if (!event || !["event", "room"].includes(destination)) notFound();
  const href = `/#${new URLSearchParams({ view: destination, event: id, mode: "guest" })}`;
  return (
    <main className="share-landing">
      <p className="eyebrow">MEHFIL</p>
      <h1>{event.title}</h1>
      <p>
        {event.category} · {event.area}
        {event.city ? `, ${event.city}` : ""} ·{" "}
        {event.priceInr
          ? `Rs ${event.priceInr} per person, pay at venue`
          : "Free gathering"}
      </p>
      {destination === "room" && (
        <p>Only the host and approved guests can enter the room.</p>
      )}
      <OpenGathering href={href} />
      <noscript>
        <p>Enable JavaScript to request a place and use the event room.</p>
      </noscript>
    </main>
  );
}
