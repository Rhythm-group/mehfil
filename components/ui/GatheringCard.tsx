import type { Event } from "@/types/domain";
import { spotsText } from "@/components/live/HostInfo";
import { timeLabel } from "@/lib/formatters";
import Cover from "./Cover";

export type CardEvent = Pick<Event, "title" | "category" | "area" | "city" | "date" | "time" | "photo" | "priceInr" | "spotsLeft">;

export const priceLabel = (event: Pick<Event, "priceInr">) => event.priceInr ? `₹${event.priceInr.toLocaleString("en-IN")}` : "Free";
export const placeLabel = (event: Pick<Event, "area" | "city">) => event.city && event.city !== event.area ? `${event.area}, ${event.city}` : event.area;

/** A gathering in a list. Without `href` (examples) it is not a link. */
export default function GatheringCard({ event, href }: { event: CardEvent; href?: string }) {
  const few = event.spotsLeft !== undefined && event.spotsLeft > 0 && event.spotsLeft < 3;
  const body = <>
    <Cover category={event.category} date={event.date} photo={event.photo} thumbnail />
    <h3>{event.title}</h3>
    <p>{timeLabel(event.time)}, {placeLabel(event)}</p>
    <div className="mf-card-facts"><span>{priceLabel(event)}</span>{event.spotsLeft !== undefined && <span className={few ? "mf-few" : undefined}>{spotsText(event)}</span>}</div>
  </>;
  return href ? <a className="mf-card" href={href}>{body}</a> : <article className="mf-card">{body}</article>;
}
