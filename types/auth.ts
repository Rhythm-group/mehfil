export type Profile = {
  id: string;
  name: string;
  phone: string;
  dob?: string;
  email: string;
  verified: boolean;
  hostVerified: boolean;
  /** The email address has been confirmed through the link we sent. */
  emailVerified?: boolean;
  /** Which emails the person wants. */
  emailPrefs?: import("@/lib/notification-copy").EmailPrefs;
  /** Whether the site sends email at all (an email service is configured). */
  emailDelivery?: boolean;
};

