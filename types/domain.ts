import type { JoinConditions } from "./conditions";
import type { Point } from "./location";

export type Event = {
  id: string;
  title: string;
  category: string;
  area: string;
  city?: string;
  /** The venue pin. Private like the address: only the host, and confirmed guests on the gathering day, receive it. */
  venuePoint?: Point;
  photo?: string;
  date: string;
  time: string;
  end: string;
  capacity: number;
  host: string;
  description: string;
  rules: string;
  address: string;
  color: string;
  symbol: string;
  adultsOnly?: boolean;
  conditions?: JoinConditions;
  joinMode?: "open" | "approval";
  priceInr?: number;
  includes?: string;
  status?: "published" | "cancelled";
  /** Public meeting spot shown to everyone (the exact address stays private). */
  meetingPoint?: string;
  /** Up to three questions guests answer when they ask to join. */
  questions?: string[];
  /** Public facts about the host, shown on listings. */
  hostInfo?: HostInfo;
  /** Places still open for guests (the host takes one place). */
  spotsLeft?: number;
  /** When this gathering's room closed and its messages were deleted (3 days after the gathering). */
  messagesDeletedAt?: string;
};

export type HostInfo = {
  /** First name and last initial, e.g. "Aman V." */
  name: string;
  /** Profile photo, if they added one. */
  avatar?: string;
  /** Verified their identity with DigiLocker. */
  verified: boolean;
  /** Gatherings they have hosted that are now in the past. */
  hosted: number;
  /** Average rating, only once there are enough ratings to keep reviewers anonymous. */
  rating?: number;
  ratingCount: number;
};

export type Request = {
  id: string;
  eventId: string;
  user: string;
  note: string;
  status: "pending" | "approved" | "declined" | "removed" | "cancelled" | "waitlisted" | "attended";
  token: string;
  checkedIn: boolean;
  ticketCode?: string;
  guestName?: string;
  /** For the host's door check-in without signal: fingerprints of this guest's pass, on the gathering day. */
  passHashes?: string[];
  /** For the host reviewing a request: the guest's photo, "about me" and gatherings attended. */
  guestAvatar?: string;
  guestBio?: string;
  guestAttended?: number;
  /** Answers to the event's questions, in the same order. Visible to the guest and the host. */
  answers?: string[];
  /** Places this request holds: 2 for a guest bringing a friend, 0 for the friend's own request. */
  seats?: number;
  /** Set on a friend's request: the request of the guest who invited them. */
  companionOf?: string;
  /** For a guest bringing a friend who hasn't accepted yet: the code in the link they send. */
  friendToken?: string;
  /** The other person in a party: the friend (for the guest) or the guest who invited them (for the friend). */
  partnerName?: string;
  /** Paying the host by UPI, for priced gatherings. Seen only by the guest who pays and the host. */
  payment?: Payment;
};

/**
 * What a guest owes the host. Money goes straight from guest to host by UPI; Mehfil only keeps
 * what each of them said: the guest's UPI reference and the host's confirmation.
 */
export type Payment = {
  status: "pay-at-venue" | "due" | "sent" | "received" | "refund_due" | "refunded" | "expired" | "void";
  /** Rupees, for every seat the guest holds (a +1 included). */
  amount: number;
  /** When an unpaid place is released. Missing when it's too close to the gathering to release. */
  dueAt?: string;
  /** The 12-digit UPI reference the guest gave. */
  ref?: string;
  /** Short code put in the UPI note so the host can match the payment, e.g. "MEHFIL 3F9A2C". */
  code: string;
  /** For the guest while they owe: who to pay. */
  upiId?: string;
  payeeName?: string;
};

export type Message = {
  id: string;
  eventId: string;
  user: string;
  text: string;
  senderName?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Set when the host pinned this message to the top of the room. */
  pinnedAt?: string;
  /** Removed by its author or the host. The text is never sent for removed messages. */
  deleted?: boolean;
  /** True when the host removed it (as opposed to the author). */
  removedByHost?: boolean;
};

export type RoomMember = {
  id: string; name: string; role: "host" | "guest"; checkedIn?: boolean; avatar?: string;
  /** For the host only: where each guest's payment stands. */
  payment?: Payment["status"];
};

/** Someone's public profile page. */
export type Person = {
  id: string;
  /** First name and last initial. */
  name: string;
  avatar?: string;
  bio?: string;
  interests: string[];
  /** Instagram, Snapchat, LinkedIn and X usernames they added. Public. */
  socials: import("@/lib/socials").Socials;
  /** Verified their identity to host. */
  host: boolean;
  /** Gatherings they were checked in at. */
  attended: number;
  hosted: number;
  rating?: number;
  ratingCount: number;
  followers: number;
  /** Their upcoming public gatherings, if they host. */
  upcoming: Event[];
  /** For the signed-in viewer. */
  following?: boolean;
  blockedByMe?: boolean;
};

export type Review = {
  eventId: string;
  from: string;
  to: string;
  rating: number;
  tags: string[];
};

/** The signed-in user's own data (GET /state). */
export type State = {
  events: Event[];
  requests: Request[];
  notifications: AppNotification[];
  /** Hosts the user follows. */
  following: string[];
  /** People the user blocked. */
  blocked: Array<{ id: string; name: string }>;
};

/** A notice in the bell: news about the user's requests and gatherings. */
export type AppNotification = {
  id: string;
  kind: string;
  eventId: string;
  data: import("@/lib/notification-copy").NoticeData;
  read: boolean;
  createdAt: string;
};

/** One page of the public feed (GET /events). */
export type FeedPage = { items: Event[]; nextCursor: string | null };
