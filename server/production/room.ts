import type { NextRequest } from "next/server";
import { dbMessageToDomain } from "@/server/db/mappers";
import type { Message, RoomMember } from "@/types/domain";
import { adminDb, allRows, ApiFailure, dbResult, requireText } from "./config";
import { fail, ok } from "./http";
import { paymentOf } from "./payments";
import { roomMember } from "./operations";
import { currentUser } from "./auth";

const PAGE_SIZE = 50;
const MAX_CHANGES = 200;
/** Changes are fetched with a small overlap so clock differences between servers never drop a message. */
const SYNC_OVERLAP_MS = 5000;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/;

/** Messages are read with the sender's name joined in, so no second query is needed. */
const WITH_SENDER = "*, sender:users!user_id(name)";

function named(row: any): Message {
  return { ...dbMessageToDomain(row), senderName: row.sender?.name || "Guest" };
}

function rows(result: { data: any; error: any }): any[] {
  return dbResult({ data: result.data || [], error: result.error });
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
      const result = await db.from("messages").select(WITH_SENDER).eq("event_id", id).gte("updated_at", from)
        .order("updated_at", { ascending: true }).limit(MAX_CHANGES);
      return ok({ items: rows(result).map(named), syncToken });
    }

    let query = db.from("messages").select(WITH_SENDER).eq("event_id", id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE_SIZE + 1);
    if (before) {
      const [time, messageId, extra] = before.split("|");
      if (extra || !ISO_TIME.test(time) || !/^[0-9a-f-]{36}$/i.test(messageId)) throw new ApiFailure("Invalid message cursor", 400);
      query = query.or(`created_at.lt.${time},and(created_at.eq.${time},id.lt.${messageId})`);
    }
    // The pinned message is fetched alongside the first page, not after it.
    const [pageResult, pinnedResult] = await Promise.all([
      query,
      before ? null : db.from("messages").select(WITH_SENDER).eq("event_id", id)
        .not("pinned_at", "is", null).is("deleted_at", null).maybeSingle(),
    ]);
    const found = rows(pageResult);
    const page = found.slice(0, PAGE_SIZE);
    const nextCursor = found.length > PAGE_SIZE ? `${page[page.length - 1].created_at}|${page[page.length - 1].id}` : null;

    const pinnedRow = pinnedResult ? dbResult(pinnedResult) : null;
    return ok({ items: page.reverse().map(named), nextCursor, syncToken, pinned: pinnedRow ? named(pinnedRow) : null });
  } catch (error) { return fail(error); }
}

/** Access check, rate limit and insert happen in one database call (mehfil_send_message). */
export async function addMessage(req: NextRequest, id: string) {
  try {
    const user = await currentUser(req);
    const body = await req.json();
    // Keep line breaks but collapse long runs of blank lines.
    const text = requireText(body.text, "message", 1000).replace(/\n{3,}/g, "\n\n");
    const row = dbResult(await adminDb().rpc("mehfil_send_message", { p_event_id: id, p_user_id: user.id, p_text: text }));
    return ok(named(row), 201);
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
    const message = dbResult(await db.from("messages").select("id,user_id,deleted_at").eq("id", messageId).eq("event_id", id).maybeSingle());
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
    return ok(named(dbResult(await db.from("messages").select(WITH_SENDER).eq("id", messageId).single())));
  } catch (error) { return fail(error); }
}

/** GET /events/:id/room — who is in the room. Only the host sees check-in status. */
export async function roomInfo(req: NextRequest, id: string) {
  try {
    const { user, event } = await roomMember(req, id);
    const db = adminDb();
    const [guests, hostResult] = await Promise.all([
      allRows((from, to) => db.from("requests").select("id,user_id,checked_in,status,companion_of,payment_status,payment_amount,payment_due_at,payment_ref,guest:users!user_id(name,avatar_url)").eq("event_id", id).eq("status", "approved").order("id").range(from, to)),
      db.from("users").select("name,avatar_url").eq("id", event.host_id).maybeSingle(),
    ]);
    const host = dbResult(hostResult);
    const isHost = event.host_id === user.id;
    const members: RoomMember[] = [
      { id: event.host_id, name: host?.name || "Host", role: "host", avatar: host?.avatar_url || undefined },
      ...guests
        .map((g) => ({ id: g.user_id, name: g.guest?.name || "Guest", role: "guest" as const, avatar: g.guest?.avatar_url || undefined, checkedIn: isHost ? Boolean(g.checked_in) : undefined,
          // Who has paid is between each guest and the host.
          payment: isHost ? paymentOf(g)?.status : undefined }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    ];
    return ok({ members });
  } catch (error) { return fail(error); }
}
