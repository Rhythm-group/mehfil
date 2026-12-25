import type { Event } from "@/types/domain";

/** Gathering times are India Standard Time (UTC+5:30, no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000;

function istToUtc(date: string, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, min) - IST_OFFSET_MS);
}

/** 2026-12-31T13:00:00Z → "20261231T130000Z", the format calendars use. */
const stamp = (when: Date) => when.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Start and end in UTC. An end time at or before the start means the gathering runs past midnight. */
export function gatheringTimes(event: Pick<Event, "date" | "time" | "end">) {
  const start = istToUtc(event.date, event.time);
  let end = istToUtc(event.date, event.end);
  if (end <= start) end = new Date(end.getTime() + 86_400_000);
  return { start, end };
}

type CalendarInput = Pick<Event, "id" | "title" | "date" | "time" | "end" | "area" | "city" | "address">;

/** The venue if it has been revealed to this person, otherwise the neighbourhood. */
function location(event: CalendarInput) {
  const area = [event.area, event.city].filter(Boolean).join(", ");
  return event.address && !event.address.startsWith("Exact address is shared") ? event.address : area;
}

function details(event: CalendarInput, url: string) {
  return `Your gathering on Mehfil: ${url}\nThe exact address appears in Mehfil on the day.`;
}

export function googleCalendarLink(event: CalendarInput, url: string) {
  const { start, end } = gatheringTimes(event);
  const params = new URLSearchParams({
    action: "TEMPLATE", text: event.title, dates: `${stamp(start)}/${stamp(end)}`,
    details: details(event, url), location: location(event), ctz: "Asia/Kolkata",
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Escapes text for an iCalendar value (RFC 5545 §3.3.11). */
const icsText = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds lines longer than 75 octets, as calendar apps expect. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 75) {
    let cut = 75;
    while (new TextEncoder().encode(rest.slice(0, cut)).length > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/** An .ics file for Apple Calendar, Outlook and others. */
export function icsFile(event: CalendarInput, url: string, now = new Date()) {
  const { start, end } = gatheringTimes(event);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mehfil//Gatherings//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.id}@mehfil`,
    `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${icsText(event.title)}`,
    `LOCATION:${icsText(location(event))}`,
    `DESCRIPTION:${icsText(details(event, url))}`,
    `URL:${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Gathering in 2 hours", "TRIGGER:-PT2H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}
