import type { NextRequest } from "next/server";
import { dbMessageToDomain } from "@/server/db/mappers";
import type { Message, RoomMember } from "@/types/domain";
import { adminDb, ApiFailure, dbResult, requireText } from "./config";
import { fail, ok } from "./http";
import { roomMember } from "./operations";

const PAGE_SIZE = 50;
const MAX_CHANGES = 200;
/** Changes are fetched with a small overlap so clock differences between servers never drop a message. */
const SYNC_OVERLAP_MS = 5000;
const RATE_LIMIT = { messages: 20, windowMs: 60_000 };
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/;

async function senderNames(userIds: string[]) {
  if (!userIds.length) return new Map<string, string>();
  const result = await adminDb().from("users").select("id,name").in("id", [...new Set(userIds)]);
  return new Map((dbResult({ data: result.data || [], error: result.error }) as any[]).map((row) => [row.id, row.name as string]));
}

async function withNames(rows: any[]): Promise<Message[]> {
  const names = await senderNames(rows.map((row) => row.user_id));
  return rows.map((row) => ({ ...dbMessageToDomain(row), senderName: names.get(row.user_id) || "Guest" }));
}

/**
 * GET /events/:id/messages
 *  - default: the latest page, plus the pinned message and a sync token
 *  - ?before=<cursor>: an older page
 *  - ?since=<syncToken>: only messages created, removed, pinned or unpinned since the token
 */
export async function listMessages(req: NextRequest, id: string) {
  try {
    await roomMember(req, id);
    const db = adminDb();
    const syncToken = new Date().toISOString();
    const since = req.nextUrl.searchParams.get("since");
    const before = req.nextUrl.searchParams.get("before");

    if (since) {
      if (!ISO_TIME.test(since) || !Number.isFinite(Date.parse(since))) throw new ApiFailure("Invalid sync token", 400);
      const from = new Date(Date.parse(since) - SYNC_OVERLAP_MS).toISOString();
      const result = await db.from("messages").select("*").eq("event_id", id).gte("updated_at", from)
        .order("updated_at", { ascending: true }).limit(MAX_CHANGES);
      return ok({ items: await withNames(dbResult({ data: result.data || [], error: result.error })), syncToken });
    }

    let query = db.from("messages").select("*").eq("event_id", id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE_SIZE + 1);
    if (before) {
      const [time, messageId, extra] = before.split("|");
      if (extra || !ISO_TIME.test(time) || !/^[0-9a-f-]{36}$/i.test(messageId)) throw new ApiFailure("Invalid message cursor", 400);
      query = query.or(`created_at.lt.${time},and(created_at.eq.${time},id.lt.${messageId})`);
    }
    const rows: any[] = dbResult(await query.then((r: any) => ({ data: r.data || [], error: r.error })));
    const page = rows.slice(0, PAGE_SIZE);
    const nextCursor = rows.length > PAGE_SIZE ? `${page[page.length - 1].created_at}|${page[page.length - 1].id}` : null;

    let pinned: Message | null = null;
    if (!before) {
      const pinnedRow = dbResult(await db.from("messages").select("*").eq("event_id", id)
        .not("pinned_at", "is", null).is("deleted_at", null).maybeSingle());
      if (pinnedRow) [pinned] = await withNames([pinnedRow]);
    }
    return ok({ items: await withNames(page.reverse()), nextCursor, syncToken, pinned });
  } catch (error) { return fail(error); }
}

export async function addMessage(req: NextRequest, id: string) {
  try {
    const { user } = await roomMember(req, id);
    const body = await req.json();
    // Keep line breaks but collapse long runs of blank lines.
    const text = requireText(body.text, "message", 1000).replace(/\n{3,}/g, "\n\n");
    const db = adminDb();
    const windowStart = new Date(Date.now() - RATE_LIMIT.windowMs).toISOString();
    const recent = await db.from("messages").select("id").eq("event_id", id).eq("user_id", user.id)
      .gte("created_at", windowStart).limit(RATE_LIMIT.messages);
    if (dbResult({ data: recent.data || [], error: recent.error }).length >= RATE_LIMIT.messages) {
      throw new ApiFailure("You're sending messages very quickly. Wait a moment and try again.", 429);
    }
    const now = new Date().toISOString();
    const row = dbResult(await db.from("messages")
      .insert({ event_id: id, user_id: user.id, text, created_at: now, updated_at: now })
      .select("*").single());
    const [message] = await withNames([row]);
    return ok(message, 201);
  } catch (error) { return fail(error); }
}

/** PATCH /events/:id/messages/:messageId  { action: "pin" | "unpin" | "delete" } */
export async function moderateMessage(req: NextRequest, id: string, messageId: string) {
  try {
    const { user, event } = await roomMember(req, id);
    const body = await req.json();
    const action = body?.action;
    if (!["pin", "unpin", "delete"].includes(action)) throw new ApiFailure("Invalid action", 400);
    const db = adminDb();
    const message = dbResult(await db.from("messages").select("*").eq("id", messageId).eq("event_id", id).maybeSingle());
    if (!message) throw new ApiFailure("Message not found", 404);
    const isHost = event.host_id === user.id;
    const now = new Date().toISOString();

    if (action === "delete") {
      if (!isHost && message.user_id !== user.id) throw new ApiFailure("You can only delete your own messages", 403);
      if (!message.deleted_at) {
        dbResult(await db.from("messages").update({ deleted_at: now, deleted_by: user.id, pinned_at: null, updated_at: now })
          .eq("id", messageId).eq("event_id", id));
      }
    } else {
      if (!isHost) throw new ApiFailure("Only the host can pin messages", 403);
      if (action === "pin") {
        if (message.deleted_at) throw new ApiFailure("A removed message can't be pinned", 409);
        // One pinned message per room: unpin the current one first.
        dbResult(await db.from("messages").update({ pinned_at: null, updated_at: now })
          .eq("event_id", id).not("pinned_at", "is", null).neq("id", messageId));
        dbResult(await db.from("messages").update({ pinned_at: now, updated_at: now }).eq("id", messageId).eq("event_id", id));
      } else {
        dbResult(await db.from("messages").update({ pinned_at: null, updated_at: now }).eq("id", messageId).eq("event_id", id));
      }
    }
    const updated = dbResult(await db.from("messages").select("*").eq("id", messageId).single());
    const [result] = await withNames([updated]);
    return ok(result);
  } catch (error) { return fail(error); }
}

/** GET /events/:id/room — who is in the room. Only the host sees check-in status. */
export async function roomInfo(req: NextRequest, id: string) {
  try {
    const { user, event } = await roomMember(req, id);
    const db = adminDb();
    const guests: any[] = dbResult(await db.from("requests").select("user_id,checked_in").eq("event_id", id).eq("status", "approved").limit(100)
      .then((r: any) => ({ data: r.data || [], error: r.error })));
    const names = await senderNames([event.host_id, ...guests.map((g) => g.user_id)]);
    const isHost = event.host_id === user.id;
    const members: RoomMember[] = [
      { id: event.host_id, name: names.get(event.host_id) || "Host", role: "host" },
      ...guests
        .map((g) => ({ id: g.user_id, name: names.get(g.user_id) || "Guest", role: "guest" as const, checkedIn: isHost ? Boolean(g.checked_in) : undefined }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    ];
    return ok({ members });
  } catch (error) { return fail(error); }
}
