import { NextResponse } from "next/server";
import { safeError } from "./config";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * For public, signed-out reads only (event listings). Lets the CDN serve a copy for 30 seconds and a
 * stale copy for 2 minutes while it refreshes. Never use for anything personal: responses vary by
 * Authorization so a signed-in request is never served a cached anonymous copy, or vice versa.
 */
export function okPublic<T>(data: T) {
  return NextResponse.json({ success: true, data }, {
    headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120", Vary: "Authorization" },
  });
}

export function fail(error: unknown) {
  const safe = safeError(error);
  return NextResponse.json(
    { success: false, error: safe.message },
    { status: safe.status, headers: { "Cache-Control": "no-store" } },
  );
}
