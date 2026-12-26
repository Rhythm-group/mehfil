import type { Event, HostInfo as Host } from "@/types/domain";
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

function VerifiedMark() {
  return <svg className="live-verified-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14.6 5l3.5-.4.9 3.4 3 1.9-1.4 3.2 1.4 3.2-3 1.9-.9 3.4-3.5-.4L12 23.5 9.4 21l-3.5.4-.9-3.4-3-1.9 1.4-3.2L2 9.7l3-1.9.9-3.4 3.5.4Z" /><path className="live-verified-tick" d="m8 12.5 2.8 2.8L16.5 9.6" /></svg>;
}

/** One line for listing cards: "Hosted by Aman V. ✓". */
export function HostByline({ host }: { host: Host }) {
  return <span className="live-card-host">Hosted by {host.name}{host.verified && <><VerifiedMark /><span className="live-sr-only">, ID verified</span></>}</span>;
}

/** The host block on a gathering page: who they are and why a stranger might trust them. */
export default function HostCard({ host, hostId, profile }: { host: Host; hostId: string; profile: { href: string; onClick: (e: React.MouseEvent) => void } }) {
  return <div className="live-host-info">
    <Avatar name={host.name} id={hostId} src={host.avatar} size="lg" />
    <div>
      <p className="live-host-name">Hosted by <a {...profile}><strong>{host.name}</strong></a></p>
      <p className="live-host-facts">
        {host.verified && <span className="live-verified"><VerifiedMark />ID verified with DigiLocker</span>}
        <span>{trackRecord(host)}</span>
      </p>
    </div>
  </div>;
}
