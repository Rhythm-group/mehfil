import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult, requireText } from "@/server/production/config";
import { fail, ok } from "@/server/production/http";

const kinds = new Set(["safety", "content", "privacy", "urgent_privacy", "removal", "other"]);

export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== req.nextUrl.origin) throw new ApiFailure("Invalid origin", 403);
    const body = await req.json();
    if (body.website) return ok({ received: true }); // Honeypot for automated submissions.
    const name = requireText(body.name, "name", 100);
    const email = requireText(body.email, "email", 160).toLowerCase();
    const details = requireText(body.details, "details", 4000);
    const source = typeof body.source === "string" ? body.source.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiFailure("Enter a valid email", 400);
    if (details.length < 30) throw new ApiFailure("Describe the concern in at least 30 characters", 400);
    if (!kinds.has(body.kind)) throw new ApiFailure("Choose a concern type", 400);
    if (source && (source.length > 500 || !/^https?:\/\//.test(source))) throw new ApiFailure("Enter a valid page link", 400);
    const db = adminDb();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = await db.from("grievances").select("id").eq("complainant_email", email).gte("created_at", since).limit(5);
    if (dbResult({ data: recent.data || [], error: recent.error }).length >= 5) throw new ApiFailure("Please allow us time to review your recent reports", 429);
    const result = await db.from("grievances").insert({ complainant_name: name, complainant_email: email, kind: body.kind, source_url: source || null, details })
      .select("id").single();
    const row = dbResult(result);
    return ok({ id: row.id, received: true }, 201);
  } catch (error) { return fail(error); }
}
