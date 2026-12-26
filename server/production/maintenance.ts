import type { NextRequest } from "next/server";
import { adminDb, dbResult } from "./config";
import { fail, ok } from "./http";
import { requireCronSecret } from "./notifications";

const COVERS = "event-covers";
const MARKER = `/storage/v1/object/public/${COVERS}/`;
/** Never touch a cover younger than this: the host may still be filling in the form. */
const GRACE_MS = 48 * 3600_000;

const pathOf = (url: unknown) => typeof url === "string" && url.includes(MARKER) ? decodeURIComponent(url.split(MARKER)[1]) : "";

/**
 * Cover photos that no gathering or draft uses, older than two days: uploaded and then replaced,
 * or for a listing that was never published. Their card-sized copies go with them.
 */
export async function removeUnusedCovers(db = adminDb(), now = Date.now()) {
  const storage = db.storage.from(COVERS);
  const [events, drafts] = await Promise.all([
    db.from("events").select("photo_url").not("photo_url", "is", null),
    db.from("event_drafts").select("data"),
  ]);
  const used = new Set<string>();
  for (const row of dbResult({ data: events.data || [], error: events.error }) as any[]) used.add(pathOf(row.photo_url));
  for (const row of dbResult({ data: drafts.data || [], error: drafts.error }) as any[]) used.add(pathOf(row.data?.photo));
  // A used cover keeps its card-sized copy (cover.png → cover-thumb.jpg).
  for (const path of [...used]) if (path) used.add(path.replace(/\.\w+$/, "-thumb.jpg"));

  const { data: folders, error } = await storage.list("", { limit: 1000 });
  if (error) throw error;
  const unused: string[] = [];
  for (const folder of folders || []) {
    const { data: files } = await storage.list(folder.name, { limit: 1000 });
    for (const file of files || []) {
      const path = `${folder.name}/${file.name}`;
      const created = Date.parse(file.created_at || "");
      if (Number.isFinite(created) && now - created > GRACE_MS && !used.has(path)) unused.push(path);
    }
  }
  for (let i = 0; i < unused.length; i += 100) await storage.remove(unused.slice(i, i + 100));
  return unused.length;
}

/** POST /maintenance — woken once a day by the database schedule. */
export async function maintenanceRoute(req: NextRequest) {
  try {
    requireCronSecret(req);
    return ok({ removedCovers: await removeUnusedCovers() });
  } catch (error) { return fail(error); }
}
