export type Profile = {
  id: string;
  name: string;
  phone: string;
  dob?: string;
  email: string;
  verified: boolean;
  /** Has published a gathering. */
  isHost: boolean;
  avatar?: string;
  bio?: string;
  interests?: string[];
  /** Social profile usernames (public on their profile). */
  socials?: import("@/lib/socials").Socials;
  /** For hosts: how many people follow them. */
  followerCount?: number;
  /** The email address has been confirmed through the link we sent. */
  emailVerified?: boolean;
  /** A confirmation link has gone out for the current address. */
  emailLinkSent?: boolean;
  /** Which emails the person wants. */
  emailPrefs?: import("@/lib/notification-copy").EmailPrefs;
  /** Whether the site sends email at all (an email service is configured). */
  emailDelivery?: boolean;
};

