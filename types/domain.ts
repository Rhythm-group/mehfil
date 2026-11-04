import type { JoinConditions, JoinAnswers } from "./conditions";
import type { Point } from "./location";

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
};

export type Request = {
  id: string;
  eventId: string;
  user: string;
  note: string;
  status: "pending" | "approved" | "declined" | "removed" | "cancelled";
  token: string;
  checkedIn: boolean;
  paymentStatus?: "pay-at-venue";
};

export type Message = {
  id: string;
  eventId: string;
  user: string;
  text: string;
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
