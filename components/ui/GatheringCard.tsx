import type { Event } from "@/types/domain";
import { HostByline, spotsText } from "@/components/live/HostInfo";
import { timeLabel } from "@/lib/formatters";
import Cover from "./Cover";

export type CardEvent = Pick<Event, "title" | "category" | "area" | "city" | "date" | "time" | "photo" | "priceInr" | "spotsLeft" | "hostInfo">;

export const priceLabel = (event: Pick<Event, "priceInr">) => event.priceInr ? `₹${event.priceInr.toLocaleString("en-IN")}` : "Free";
export const placeLabel = (event: Pick<Event, "area" | "city">) => event.city && event.city !== event.area ? `${event.area}, ${event.city}` : event.area;

type Props = { event: CardEvent; href?: string; onClick?: (e: React.MouseEvent) => void; heading?: "h2" | "h3" };

/** A gathering in a list. Without `href` (examples) it is not a link. */
export default function GatheringCard({ event, href, onClick, heading: Heading = "h3" }: Props) {
  const few = event.spotsLeft !== undefined && event.spotsLeft > 0 && event.spotsLeft < 3;
  const body = <>
    <Cover event={event} date={event.date || undefined} thumbnail />
    <Heading>{event.title}</Heading>
    <p>{event.time && `${timeLabel(event.time)}, `}{placeLabel(event)}</p>
    {event.hostInfo && <p className="mf-card-host"><HostByline host={event.hostInfo} /></p>}
    <div className="mf-card-facts"><span>{priceLabel(event)}</span>{event.spotsLeft !== undefined && <span className={few ? "mf-few" : undefined}>{spotsText(event)}</span>}</div>
  </>;
  return href ? <a className="mf-card" href={href} onClick={onClick}>{body}</a> : <article className="mf-card">{body}</article>;
}
