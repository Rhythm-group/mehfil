/** Initials for someone without a photo. */
function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "?";
}

/** Stable, well-spread colour per person (golden-angle steps keep similar ids visibly different). */
function hue(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return Math.round((h % 1000) * 137.508) % 360;
}

/**
 * A person's photo, or their initials on a colour of their own. Decorative: the name always appears
 * next to it. Every photo on the site goes through here, so who may see photos can change in one place.
 */
export default function Avatar({ name, id, src, size = "md" }: { name: string; id: string; src?: string; size?: "md" | "lg" | "xl" }) {
  return src
    ? <img className={`live-avatar live-avatar--${size}`} src={src} alt="" loading="lazy" decoding="async" />
    : <span className={`live-avatar live-avatar--${size}`} aria-hidden="true" style={{ "--avatar-hue": hue(id) } as React.CSSProperties}>{initials(name)}</span>;
}
