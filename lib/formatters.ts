import type { Event } from "@/types";

export function priceLabel(event: Event): string {
  return event.priceInr
    ? `Rs ${event.priceInr.toLocaleString("en-IN")}`
    : "Free";
}

export function joinLabel(event: Event): string {
  return event.priceInr
    ? `${event.joinMode === "open" ? "Join" : "Request to join"} for ${priceLabel(event)}`
    : event.joinMode === "open"
      ? "Join"
      : "Request to join";
}

export function dateLabel(date: string): string {
  return new Date(date + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function timeLabel(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h >= 12 ? "pm" : "am"}`;
}
