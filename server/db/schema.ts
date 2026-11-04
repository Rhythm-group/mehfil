/**
 * Database Schema Definitions for Mehfil
 *
 * Designed for PostgreSQL / SQLite using Drizzle or Prisma.
 * Team members can map these directly to ORM models or SQL migrations.
 */

export interface UserTable {
  id: string; // uuid or nano-id
  phone: string; // E.164 or 10-digit Indian phone
  name: string;
  email: string;
  dob?: string | null;
  verified: boolean;
  hostVerified: boolean;
  avatarUrl?: string | null;
  createdAt: string; // ISO-8601
  updatedAt: string;
}

export interface EventTable {
  id: string; // slug-id e.g. "sunday-table"
  title: string;
  category: "Board games" | "Music" | "Outdoors" | "Study & coding" | "Sports" | "Chess";
  area: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  photoUrl?: string | null;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  endTime: string; // HH:mm
  capacity: number; // 2 - 20
  hostId: string; // references UserTable.id
  description: string;
  rules: string;
  address: string; // Hidden until event day for approved guests
  color: string;
  symbol: string;
  adultsOnly: boolean;
  minAge?: 0 | 18 | 21 | null;
  studentsOnly: boolean;
  womenOnly: boolean;
  profileRequired: boolean;
  friendsWelcome: boolean;
  joinNote?: string | null;
  joinMode: "open" | "approval";
  priceInr?: number | null;
  includes?: string | null;
  createdAt: string;
}

export interface RequestTable {
  id: string;
  eventId: string; // references EventTable.id
  userId: string; // references UserTable.id
  note: string;
  status: "pending" | "approved" | "declined" | "removed" | "cancelled";
  token: string; // Cryptographic QR token
  checkedIn: boolean;
  checkedInAt?: string | null;
  paymentStatus?: "pay-at-venue" | "paid" | null;
  createdAt: string;
}

export interface MessageTable {
  id: string;
  eventId: string; // references EventTable.id
  userId: string; // references UserTable.id
  text: string;
  createdAt: string;
}

export interface ReviewTable {
  id: string;
  eventId: string; // references EventTable.id
  fromUserId: string; // references UserTable.id
  toUserId: string; // references UserTable.id
  rating: number; // 1 - 5
  tags: string[]; // JSON array
  createdAt: string;
}

export interface ReportTable {
  id: string;
  eventId: string;
  userId: string;
  reason: string;
  status: "pending" | "resolved" | "dismissed";
  createdAt: string;
}
