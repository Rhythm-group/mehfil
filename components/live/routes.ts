export type View = "discover" | "event" | "plans" | "host" | "create" | "room" | "pass" | "checkin" | "reviews" | "profile";
export type Route = { view: View; id: string };

const views: View[] = ["discover", "event", "plans", "host", "create", "room", "pass", "checkin", "reviews", "profile"];

/** The URL for a screen. Screens without their own page use a `/events#view=…` fragment. */
export function pathFor(view: View, id = "") {
  if (view === "discover") return "/events";
  if (view === "create") return "/create";
  if (view === "profile") return "/signin";
  if (view === "plans") return "/my-gatherings";
  if (view === "host" && !id) return "/host";
  if (view === "event") return `/r/${encodeURIComponent(id)}`;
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
  return null;
}

export function currentRoute(): Route {
  if (typeof window === "undefined") return { view: "discover", id: "" };
  if (window.location.hash.startsWith("#view=")) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const view = params.get("view") as View;
    return { view: views.includes(view) ? view : "discover", id: params.get("event") || "" };
  }
  return routeFromPath(window.location.pathname) || { view: "discover", id: "" };
}
