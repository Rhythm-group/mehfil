/**
 * Social profiles people can add to their Mehfil profile. Only the username is stored; Mehfil
 * builds the link itself, so a "LinkedIn" button can never point anywhere but LinkedIn.
 * The patterns match the database checks in migration 20270107_profile_socials.
 */
export type SocialKey = "instagram" | "snapchat" | "linkedin" | "x";
export type Socials = Partial<Record<SocialKey, string>>;

type Network = {
  key: SocialKey;
  label: string;
  /** What a username looks like on that network. */
  pattern: RegExp;
  /** Pasted profile addresses we recognise, capturing the username. */
  hosts: RegExp;
  url: (handle: string) => string;
  /** Shown under the field. */
  example: string;
};

export const SOCIAL_NETWORKS: Network[] = [
  {
    key: "instagram", label: "Instagram",
    pattern: /^(?!.*\.\.)(?!\.)(?!.*\.$)[A-Za-z0-9._]{1,30}$/,
    hosts: /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)/i,
    url: (h) => `https://www.instagram.com/${h}/`, example: "your.username or instagram.com/your.username",
  },
  {
    key: "snapchat", label: "Snapchat",
    pattern: /^[A-Za-z][A-Za-z0-9._-]{1,13}[A-Za-z0-9]$/,
    hosts: /^(?:https?:\/\/)?(?:www\.)?snapchat\.com\/(?:add\/)?([^/?#]+)/i,
    url: (h) => `https://www.snapchat.com/add/${h}`, example: "your username or snapchat.com/add/username",
  },
  {
    key: "linkedin", label: "LinkedIn",
    pattern: /^[A-Za-z0-9-]{3,100}$/,
    hosts: /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#]+)/i,
    url: (h) => `https://www.linkedin.com/in/${h}/`, example: "linkedin.com/in/your-name",
  },
  {
    key: "x", label: "X (Twitter)",
    pattern: /^[A-Za-z0-9_]{1,15}$/,
    hosts: /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+)/i,
    url: (h) => `https://x.com/${h}`, example: "@username or x.com/username",
  },
];

/**
 * The username from whatever someone typed or pasted: "@name", "name", or a profile link.
 * Returns "" for an empty field and null when it isn't a valid username for that network.
 */
export function parseSocial(key: SocialKey, input: string): string | null {
  const network = SOCIAL_NETWORKS.find((n) => n.key === key);
  if (!network) return null;
  let value = input.trim();
  if (!value) return "";
  const fromLink = network.hosts.exec(value);
  if (fromLink) value = fromLink[1];
  else if (/[/:]/.test(value)) return null; // A link to some other site.
  try { value = decodeURIComponent(value); } catch { return null; }
  value = value.replace(/^@/, "");
  return network.pattern.test(value) ? value : null;
}

export function socialUrl(key: SocialKey, handle: string) {
  return SOCIAL_NETWORKS.find((n) => n.key === key)!.url(handle);
}

/** Socials from a users row (only the ones set). */
export function socialsOf(row: { social_instagram?: string | null; social_snapchat?: string | null; social_linkedin?: string | null; social_x?: string | null }): Socials {
  const found: Socials = {};
  for (const { key } of SOCIAL_NETWORKS) {
    const value = row[`social_${key}` as const];
    if (value) found[key] = value;
  }
  return found;
}
