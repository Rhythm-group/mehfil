import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult, requireText } from "./config";
import { fail, ok } from "./http";
import { takeKeyedAction, trustedClientIp } from "./limits";
import { alertTeamSoon } from "./reports";

const KINDS: Record<string, string> = { safety: "Safety", content: "Content", privacy: "Privacy", urgent_privacy: "Urgent privacy", removal: "Removal request", other: "Something else" };
const MAX_BODY_BYTES = 16_384;
const IP_HOURLY_MAX = 10;
const IP_DAILY_MAX = 20;
const EMAIL_DAILY_MAX = 5;

async function readBoundedText(req: NextRequest): Promise<string> {
  if (!req.body) {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) throw new ApiFailure("Request too large", 413);
    return raw;
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new ApiFailure("Request too large", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

async function readBoundedJson(req: NextRequest): Promise<Record<string, unknown>> {
  const raw = await readBoundedText(req);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiFailure("Invalid request body", 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiFailure("Invalid request body", 400);
  }
  return parsed as Record<string, unknown>;
}

/** POST /api/v1/grievances — anonymous concern/removal form with IP and atomic email limits. */
export async function submitGrievance(req: NextRequest, db?: any, alertTeam: typeof alertTeamSoon = alertTeamSoon) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== req.nextUrl.origin) throw new ApiFailure("Invalid origin", 403);
    const contentLength = Number(req.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      throw new ApiFailure("Request too large", 413);
    }

    const client = db ?? adminDb();
    const ipKey = trustedClientIp(req) ?? "unknown";
    await takeKeyedAction(
      "grievance_ip",
      ipKey,
      IP_HOURLY_MAX,
      3_600,
      "Too many reports from your network. Please try again later.",
      client,
    );
    if (ipKey !== "unknown") {
      await takeKeyedAction(
        "grievance_ip_day",
        ipKey,
        IP_DAILY_MAX,
        86_400,
        "Too many reports from your network today. Please try again tomorrow.",
        client,
      );
    }

    const body = await readBoundedJson(req);
    if (body.website) return ok({ received: true }); // Honeypot for automated submissions.
    const name = requireText(body.name, "name", 100);
    const email = requireText(body.email, "email", 160).toLowerCase();
    const details = requireText(body.details, "details", 4000);
    const source = typeof body.source === "string" ? body.source.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiFailure("Enter a valid email", 400);
    if (details.length < 30) throw new ApiFailure("Describe the concern in at least 30 characters", 400);
    if (typeof body.kind !== "string" || !Object.hasOwn(KINDS, body.kind)) throw new ApiFailure("Choose a concern type", 400);
    if (source && (source.length > 500 || !/^https?:\/\//.test(source))) throw new ApiFailure("Enter a valid page link", 400);

    await takeKeyedAction(
      "grievance_email",
      email,
      EMAIL_DAILY_MAX,
      86_400,
      "Please allow us time to review your recent reports",
      client,
    );

    const result = await client.from("grievances").insert({
      complainant_name: name,
      complainant_email: email,
      kind: body.kind,
      source_url: source || null,
      details,
    }).select("id").single();
    const row = dbResult(result);
    alertTeam({ id: row.id, label: KINDS[body.kind], text: [details, source && `Page: ${source}`].filter(Boolean).join("\n\n") });
    return ok({ id: row.id, received: true }, 201);
  } catch (error) { return fail(error); }
}
