import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { reportError } from "./report-error";

export class ApiFailure extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

export function adminDb() {
  const client = getSupabaseAdminClient();
  if (!client) throw new ApiFailure("Production database is not configured", 503);
  // The checked-in Supabase type file predates the production migration and
  // lacks the Relationships metadata required for PostgREST inference.
  return client as any;
}

export function safeError(error: unknown) {
  if (error instanceof ApiFailure) return error;
  console.error("[production-api]", error);
  reportError(error, "api");
  return new ApiFailure("The request could not be completed", 503);
}

export function requireText(value: unknown, field: string, max: number, allowEmpty = false) {
  if (typeof value !== "string" || value.length > max || (!allowEmpty && !value.trim())) {
    throw new ApiFailure(`Invalid ${field}`, 400);
  }
  return value.trim();
}

/** Every row of a query, a page at a time: the database hands out at most 1,000 at once. Give `page` a fixed order. */
export async function allRows(page: (from: number, to: number) => PromiseLike<{ data: any; error: any }>): Promise<any[]> {
  const all: any[] = [];
  for (;;) {
    const result = await page(all.length, all.length + DB_ROWS - 1);
    const rows: any[] = dbResult({ data: result.data || [], error: result.error });
    all.push(...rows);
    if (rows.length < DB_ROWS) return all;
  }
}
export const DB_ROWS = 1000;

export function dbResult(result: { data: any; error: { message: string; code?: string } | null }): any {
  if (result.error) {
    const message = result.error.message;
    const expected: Record<string, number> = {
      "Event not found": 404,
      "Reservation not found": 404,
      "Active reservation not found": 404,
      "Only the host may decide": 403,
      "Only the host may check in": 403,
      "Only the host may cancel": 403,
      "Host cannot reserve own event": 403,
      "Paid reservations are unavailable": 403,
      "Invalid note": 400,
      "Invalid pass": 400,
      "Event is closed": 409,
      "Invalid reservation transition": 409,
      "Checked-in reservation cannot be cancelled": 409,
      "Pass already used": 409,
      "Check-in opens two hours before the gathering and closes at its end": 409,
      "Started event cannot be cancelled here": 409,
      "Forbidden": 403,
      "This room's messages have been deleted": 409,
      "Only the host may edit": 403,
      "Places can't go below the guests already confirmed": 409,
      "The price can't go up once guests have joined": 409,
      "Who can join can't change once guests have joined": 409,
      "Questions can't change once guests have asked to join": 409,
      "Choose an upcoming event time": 400,
      "Account not found": 404,
      "A gathering you host has guests checked in. Delete your account after it ends.": 409,
      "Invalid party size": 400,
      "This gathering is one person per request": 400,
      "This invite has already been used or is no longer valid": 404,
      "You can't be your own +1": 400,
      "You already have a place or a request for this gathering": 409,
      "Decide on the guest who invited them": 409,
      "No open +1 invite to remove": 409,
      "This gathering is closed": 403,
      "Invalid message": 400,
      "You're sending messages very quickly. Wait a moment and try again.": 429,
      "Checked-in event cannot be cancelled here": 409,
      "Enter the 12-digit UPI reference": 400,
      "No payment is due for this place": 409,
      "Only the host may confirm payments": 403,
      "Invalid payment update": 409,
      "How guests pay can't change once people have asked to join": 409,
      "Host verification required": 403,
      "This gathering isn't available to you": 403,
      "Add your date of birth before accepting": 403,
      "Age requirement is not met": 403,
    };
    if (expected[message]) throw new ApiFailure(message, expected[message]);
    if (result.error.code === "23505") throw new ApiFailure("This action was already completed", 409);
    // Supabase errors don't serialise usefully as objects; log the fields that explain the failure.
    const { code, details, hint } = result.error as { code?: string; details?: string; hint?: string };
    console.error(`[production-db] ${code || "no-code"}: ${message}${details ? ` | ${details}` : ""}${hint ? ` | hint: ${hint}` : ""}`);
    reportError(new Error(`Database ${code || "error"}: ${message}`), "database");
    throw new ApiFailure("Database operation failed", 503);
  }
  return result.data;
}
