"use client";

import { parseSocial, SOCIAL_NETWORKS, socialUrl, type SocialKey, type Socials } from "@/lib/socials";

/** Simple one-colour marks, drawn to sit with the rest of Mehfil's line icons. */
function SocialIcon({ network }: { network: SocialKey }) {
  const common = { viewBox: "0 0 24 24", "aria-hidden": true, className: "live-social-icon" } as const;
  if (network === "instagram") return <svg {...common}><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle className="live-social-dot" cx="17.2" cy="6.8" r="1" /></svg>;
  if (network === "snapchat") return <svg {...common}><path d="M12 3.5c2.9 0 4.8 2.1 4.8 5v2.2l1.6-.5c.6-.2 1.1.5.6.9l-1.9 1.3c.6 1.9 1.9 3 3.4 3.4-.2.7-1.3 1-2.6 1.1-.2.6-.3 1.2-.6 1.4-.5.3-1.4-.2-2.6.1-1 .3-1.6 1.6-2.7 1.6s-1.7-1.3-2.7-1.6c-1.2-.3-2.1.2-2.6-.1-.3-.2-.4-.8-.6-1.4-1.3-.1-2.4-.4-2.6-1.1 1.5-.4 2.8-1.5 3.4-3.4L4.6 11.1c-.5-.4 0-1.1.6-.9l1.6.5V8.5c0-2.9 1.9-5 5.2-5Z" /></svg>;
  if (network === "linkedin") return <svg {...common}><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 10.5v6M8 7.6v.1M11.5 16.5v-3.6c0-1.4 1-2.4 2.3-2.4s2.2 1 2.2 2.4v3.6M11.5 10.5v6" /></svg>;
  return <svg {...common}><path d="M4.5 4.5l15 15M19.5 4.5l-15 15" /></svg>;
}

/** Someone's socials as buttons on their profile. Links open the real network in a new tab. */
export function SocialLinks({ socials, name }: { socials: Socials; name: string }) {
  const present = SOCIAL_NETWORKS.filter((n) => socials[n.key]);
  if (!present.length) return null;
  const first = name.split(" ")[0];
  return <ul className="live-socials" aria-label={`${first}'s social profiles`}>
    {present.map((n) => <li key={n.key}>
      <a href={socialUrl(n.key, socials[n.key]!)} target="_blank" rel="noopener noreferrer nofollow ugc"
        aria-label={`${first} on ${n.label}: ${n.key === "linkedin" ? socials[n.key] : `@${socials[n.key]}`} (opens in a new tab)`}>
        <SocialIcon network={n.key} />
        <span>{n.key === "linkedin" ? "LinkedIn" : `@${socials[n.key]}`}</span>
      </a>
    </li>)}
  </ul>;
}

export type SocialErrors = Partial<Record<SocialKey, string>>;

/** Reads and checks the socials fields of a profile form. */
export function readSocialFields(form: FormData): { socials: Record<SocialKey, string>; errors: SocialErrors } {
  const socials = {} as Record<SocialKey, string>;
  const errors: SocialErrors = {};
  for (const n of SOCIAL_NETWORKS) {
    const handle = parseSocial(n.key, String(form.get(`social_${n.key}`) || ""));
    if (handle === null) errors[n.key] = `That doesn't look like ${/^[AEIOU]/.test(n.label) ? "an" : "a"} ${n.label} username or profile link.`;
    else socials[n.key] = handle;
  }
  return { socials, errors };
}

/** The socials part of the profile form. */
export function SocialFields({ socials, errors }: { socials?: Socials; errors: SocialErrors }) {
  return <fieldset className="live-social-fields">
    <legend>Socials <span className="live-optional">(optional)</span></legend>
    <p className="live-hint">Shown publicly on your profile, so people you meet can find you. Paste a profile link or type a username.</p>
    {SOCIAL_NETWORKS.map((n) => {
      const id = `social-${n.key}`;
      const error = errors[n.key];
      return <div className="live-social-field" key={n.key}>
        <label htmlFor={id}><SocialIcon network={n.key} />{n.label}</label>
        <input id={id} name={`social_${n.key}`} defaultValue={socials?.[n.key] || ""} autoComplete="off" autoCapitalize="none" spellCheck={false}
          maxLength={300} placeholder={n.example} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        {error && <p className="live-field-error" id={`${id}-error`} role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>{error}</p>}
      </div>;
    })}
  </fieldset>;
}
