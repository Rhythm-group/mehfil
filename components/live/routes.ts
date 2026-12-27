export type View = "discover" | "event" | "plans" | "host" | "create" | "room" | "pass" | "checkin" | "reviews" | "profile" | "person";
export type Route = { view: View; id: string };

const views: View[] = ["discover", "event", "plans", "host", "create", "room", "pass", "checkin", "reviews", "profile", "person"];

/** Where people without an account browse gatherings: the landing page. */
export const PUBLIC_BROWSE = "/#gatherings";

/** The URL for a screen. Screens without their own page use a `/events#view=…` fragment. */
export function pathFor(view: View, id = "") {
  if (view === "discover") return "/events";
  // For create, `id` is a draft id or "copy:<eventId>" to start from a past gathering.
  if (view === "create") return id ? `/create?draft=${encodeURIComponent(id)}` : "/create";
  if (view === "profile") return "/signin";
  if (view === "plans") return "/my-gatherings";
  // For host, `id` is a gathering to scroll to and open in Host studio.
  if (view === "host") return id ? `/host?event=${encodeURIComponent(id)}` : "/host";
  if (view === "event") return `/r/${encodeURIComponent(id)}`;
  // Someone's profile; `id` is their user id.
  if (view === "person") return `/u/${encodeURIComponent(id)}`;
  return `/events#${new URLSearchParams({ view, event: id })}`;
}

export function routeFromPath(pathname: string): Route | null {
  pathname = pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/events" || pathname === "/") return { view: "discover", id: "" };
  if (pathname === "/create") return { view: "create", id: "" };
  if (pathname === "/signin") return { view: "profile", id: "" };
  if (pathname === "/my-gatherings") return { view: "plans", id: "" };
  if (pathname === "/host") return { view: "host", id: "" };
  const invite = pathname.match(/^\/r\/([^/]+)\/?$/);
  if (invite) return { view: "event", id: decodeURIComponent(invite[1]) };
  const person = pathname.match(/^\/u\/([^/]+)\/?$/);
  if (person) return { view: "person", id: decodeURIComponent(person[1]) };
  return null;
}

/** The screen a full address points at, including the ones kept after the # and drafts. */
export function routeFromUrl(url: URL): Route | null {
  if (url.hash.startsWith("#view=")) {
    const params = new URLSearchParams(url.hash.slice(1));
    const view = params.get("view") as View;
    return { view: views.includes(view) ? view : "discover", id: params.get("event") || "" };
  }
  const route = routeFromPath(url.pathname);
  if (route?.view === "create") route.id = url.searchParams.get("draft") || "";
  if (route?.view === "host") route.id = url.searchParams.get("event") || "";
  return route;
}

export function currentRoute(): Route {
  return (typeof window !== "undefined" && routeFromUrl(new URL(window.location.href))) || { view: "discover", id: "" };
}
