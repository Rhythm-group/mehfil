import type { Point } from "@/types/location";

const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || "";
const coords = (p: Point) => `${p.latitude},${p.longitude}`;

/** Opens the spot in Google Maps (the app on phones). Needs no API key. */
export const mapsLink = (p: Point) => `https://www.google.com/maps/search/?api=1&query=${coords(p)}`;
export const directionsTo = (p: Point) => `https://www.google.com/maps/dir/?api=1&destination=${coords(p)}`;

/**
 * The venue pin for people who may see it (the host, and confirmed guests on the day): a small
 * embedded map when a Maps key is set, and always a directions link.
 */
export default function VenueMap({ point, title }: { point: Point; title: string }) {
  return <div className="live-venue-map">
    {MAPS_KEY && <iframe
      title={`Map showing where ${title} is`}
      src={`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(MAPS_KEY)}&q=${coords(point)}&zoom=16`}
      loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
    <div className="live-venue-map-actions">
      <a className="mf-btn mf-btn--quiet mf-btn--small" href={directionsTo(point)} target="_blank" rel="noopener noreferrer">Get directions<span className="live-sr-only"> in Google Maps (opens in a new tab)</span></a>
      <a className="live-link-button" href={mapsLink(point)} target="_blank" rel="noopener noreferrer">Open in Google Maps<span className="live-sr-only"> (opens in a new tab)</span></a>
    </div>
  </div>;
}
