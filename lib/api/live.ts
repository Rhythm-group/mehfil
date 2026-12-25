import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function liveAuth() {
  const client = createSupabaseBrowserClient();
  if (!client) throw new Error("Live sign-in is not configured");
  return client;
}

export async function liveRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const client = liveAuth();
  const { data: { session } } = await client.auth.getSession();
  const headers = new Headers(init?.headers);
  if (session?.access_token) headers.set("Authorization", `Bearer ${session.access_token}`);
  // FormData (file uploads) sets its own multipart content type.
  if (typeof init?.body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/v1${path}`, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.error || `Request failed (${response.status})`);
  }
  return payload.data as T;
}

export function livePost<T>(path: string, body: unknown) {
  return liveRequest<T>(path, { method: "POST", body: JSON.stringify(body) });
}

/**
 * Public data (the event feed) is fetched without the sign-in token, so every visitor gets
 * the same CDN-cached response instead of a private one per person.
 */
export async function livePublic<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { signal });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) throw new Error(payload?.error || `Request failed (${response.status})`);
  return payload.data as T;
}
