import type { Event, HostInfo as Host } from "@/types/domain";
import { Icon } from "./Art";
import Avatar from "./Avatar";

/** "3 places left", "1 place left", or "Full · join the waitlist". */
export function spotsText(event: Pick<Event, "spotsLeft">) {
  if (event.spotsLeft === undefined) return "";
  if (event.spotsLeft === 0) return "Full · join the waitlist";
  return `${event.spotsLeft} ${event.spotsLeft === 1 ? "place" : "places"} left`;
}

/** "Hosted 4 gatherings · ★ 4.8 (12)", or "New host". */
export function trackRecord(host: Host) {
  const parts = [host.hosted ? `Hosted ${host.hosted} ${host.hosted === 1 ? "gathering" : "gatherings"}` : "New host"];
  if (host.rating !== undefined) parts.push(`★ ${host.rating.toFixed(1)} (${host.ratingCount})`);
  return parts.join(" · ");
}

/** One line for listing cards: "Hosted by Aman V.". */
export function HostByline({ host }: { host: Host }) {
  return <span className="live-card-host">Hosted by {host.name}</span>;
}

/** The host block on a gathering page: who they are and why a stranger might trust them. The whole of it opens their profile. */
export default function HostCard({ host, hostId, profile }: { host: Host; hostId: string; profile: { href: string; onClick: (e: React.MouseEvent) => void } }) {
  return <div className="hc">
    <Avatar name={host.name} id={hostId} src={host.avatar} size="lg" />
    <div>
      <p className="hc-name">Hosted by <a {...profile}>{host.name}</a></p>
      <p>{trackRecord(host)}</p>
    </div>
    <Icon name="back" />
  </div>;
}
