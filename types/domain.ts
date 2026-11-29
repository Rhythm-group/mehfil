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
};

export type Message = {
  id: string;
  eventId: string;
  user: string;
  text: string;
  senderName?: string;
  createdAt?: string;
};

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
