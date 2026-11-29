import { NextResponse } from "next/server";
import { safeError } from "./config";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(error: unknown) {
  const safe = safeError(error);
  return NextResponse.json(
    { success: false, error: safe.message },
    { status: safe.status, headers: { "Cache-Control": "no-store" } },
  );
}
