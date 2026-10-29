import { seed } from "./domain";
export function gatheringLink(
  origin: string,
  id: string,
  view: "event" | "room",
) {
  const url = new URL("/", origin);
  if (seed.events.some((event) => event.id === id))
    url.pathname = `/gathering/${encodeURIComponent(id)}/${view}/`;
  else
    url.hash = new URLSearchParams({
      view,
      event: id,
      mode: "guest",
    }).toString();
  return url.href;
}
