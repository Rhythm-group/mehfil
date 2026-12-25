import type { JoinConditions, JoinAnswers, Gender } from "./conditions";
import type { Point } from "./location";

export type RatioMode = "unrestricted" | "balanced_parity" | "custom_caps";

export type Event = {
  id: string;
  title: string;
  category: string;
  area: string;
  city?: string;
  publicPoint?: Point;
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
  // Quota & Ratio Settings (PRD)
  ratioMode?: RatioMode;
  maleCap?: number;
  femaleCap?: number;
  otherCap?: number;
  status?: "published" | "cancelled";
  /** Public meeting spot shown to everyone (the exact address stays private). */
  meetingPoint?: string;
  /** Up to three questions guests answer when they ask to join. */
  questions?: string[];
};

export type Request = {
  id: string;
  eventId: string;
  user: string;
  note: string;
  status: "pending" | "approved" | "declined" | "removed" | "cancelled" | "waitlisted" | "attended";
  token: string;
  checkedIn: boolean;
  paymentStatus?: "pay-at-venue" | "paid";
  paymentMethod?: "upi" | "card" | "netbanking" | "venue";
  paymentId?: string;
  paidAmount?: number;
  paidAt?: string;
  gender?: Gender;
  ticketCode?: string;
  waitlistedAt?: string;
  guestName?: string;
  /** Answers to the event's questions, in the same order. Visible to the guest and the host. */
  answers?: string[];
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

export type RoomMember = { id: string; name: string; role: "host" | "guest"; checkedIn?: boolean };

export type Review = {
  eventId: string;
  from: string;
  to: string;
  rating: number;
  tags: string[];
};

export type Report = {
  eventId: string;
  user: string;
  reason: string;
};

export type State = {
  events: Event[];
  requests: Request[];
  messages: Message[];
  reviews: Review[];
  reports: Report[];
};

/** One page of the public feed (GET /events). */
export type FeedPage = { items: Event[]; nextCursor: string | null };
