import type { NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";
import { fail, ok } from "./http";
import { requireCronSecret } from "./notifications";
import { reportError } from "./report-error";

const COVERS = "event-covers";
const AVATARS = "avatars";
/** Never touch a file younger than this: the host may still be filling in the form or updating a profile. */
const GRACE_MS = 48 * 3600_000;
const DB_PAGE_SIZE = 500;
const STORAGE_PAGE_SIZE = 1000;
const REMOVE_BATCH_SIZE = 100;
const LIST_CONCURRENCY = 8;
/** Runaway safety caps so a misbehaving server errors out instead of spinning until timeout. */
const MAX_DB_PAGES = 10_000;
const MAX_STORAGE_PAGES = 1_000;
const COVER_EXT = /\.(jpe?g|png|webp)$/i;

type DbError = { message: string; code?: string } | null;
type PageResult<T> = { data: T[] | null; error: DbError };
type StorageEntry = { name: string; id?: string | null; created_at?: string | null };
type CleanupStats = { referenced: number; scanned: number; unused: number; removed: number; errors: number };

const isFolder = (entry: StorageEntry) => !entry.id && !entry.created_at;

/**
 * Extracts and decodes the bucket-relative object path from a public Supabase Storage URL.
 * Returns null for empty values or URLs outside this bucket. Throws if a URL points at this
 * bucket but cannot be decoded safely, so cleanup fails closed instead of dropping a live reference.
 */
function extractBucketPath(url: unknown, bucket: string): string | null {
  if (typeof url !== "string" || !url) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const raw = url.slice(index + marker.length).split(/[?#]/, 1)[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw).replace(/^\/+/, "");
  } catch {
    throw new Error(`Malformed ${bucket} URL encountered; aborting cleanup`);
  }
  if (!decoded) throw new Error(`Empty ${bucket} path encountered; aborting cleanup`);
  return decoded;
}

/**
 * Keyset-paginates a table ordered by primary key `id`, stopping only when an empty page arrives.
 * This reads 100% of rows even if PostgREST's `db-max-rows` is lower than DB_PAGE_SIZE.
 */
async function forEachRowById<T extends { id: string }>(
  fetchPage: (lastId: string | null, limit: number) => Promise<PageResult<T>>,
  visit: (row: T) => void,
) {
  let lastId: string | null = null;
  for (let page = 0; page < MAX_DB_PAGES; page++) {
    const batch = (dbResult(await fetchPage(lastId, DB_PAGE_SIZE)) || []) as T[];
    if (!batch.length) return;
    for (const row of batch) visit(row);
    const nextId = batch[batch.length - 1]?.id;
    if (typeof nextId !== "string" || !nextId || nextId === lastId) {
      throw new Error("Pagination cursor did not advance");
    }
    lastId = nextId;
  }
  throw new Error("Exceeded maximum pagination depth while collecting storage references");
}

async function collectUsedCovers(db: any): Promise<Set<string>> {
  const used = new Set<string>();
  await forEachRowById<{ id: string; photo_url: string | null }>(
    (lastId, limit) => {
      let query = db.from("events").select("id, photo_url").not("photo_url", "is", null)
        .order("id", { ascending: true }).limit(limit);
      if (lastId !== null) query = query.gt("id", lastId);
      return query;
    },
    (row) => {
      const path = extractBucketPath(row.photo_url, COVERS);
      if (path) used.add(path);
    },
  );
  await forEachRowById<{ id: string; photo: string | null }>(
    (lastId, limit) => {
      let query = db.from("event_drafts").select("id, photo:data->>photo").not("data->>photo", "is", null)
        .order("id", { ascending: true }).limit(limit);
      if (lastId !== null) query = query.gt("id", lastId);
      return query;
    },
    (row) => {
      const path = extractBucketPath(row.photo, COVERS);
      if (path) used.add(path);
    },
  );
  // A used cover keeps its card-sized copy (cover.png → cover-thumb.jpg), matching thumbnailUrl().
  for (const path of [...used]) {
    if (COVER_EXT.test(path)) used.add(path.replace(COVER_EXT, "-thumb.jpg"));
  }
  return used;
}

async function collectUsedAvatars(db: any): Promise<Set<string>> {
  const used = new Set<string>();
  await forEachRowById<{ id: string; avatar_url: string | null }>(
    (lastId, limit) => {
      let query = db.from("users").select("id, avatar_url").not("avatar_url", "is", null)
        .order("id", { ascending: true }).limit(limit);
      if (lastId !== null) query = query.gt("id", lastId);
      return query;
    },
    (row) => {
      const path = extractBucketPath(row.avatar_url, AVATARS);
      if (path) used.add(path);
    },
  );
  return used;
}

/**
 * Lists every object/folder directly under `prefix` using deterministic ordering.
 * Stops only when an empty page arrives so a lower server-side limit cannot truncate results.
 */
async function listStorageEntries(storage: any, prefix: string): Promise<StorageEntry[]> {
  const entries: StorageEntry[] = [];
  const seen = new Set<string>();
  let offset = 0;
  for (let page = 0; page < MAX_STORAGE_PAGES; page++) {
    const { data, error } = await storage.list(prefix, {
      limit: STORAGE_PAGE_SIZE, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Storage list failed for "${prefix}": ${error.message || "unknown error"}`);
    const batch = (data || []) as StorageEntry[];
    if (!batch.length) return entries;
    for (const entry of batch) {
      const key = `${entry.id ?? "folder"}:${entry.name}`;
      if (!entry.name || seen.has(key)) throw new Error(`Storage pagination did not advance for "${prefix}"`);
      seen.add(key);
      entries.push(entry);
    }
    offset += batch.length;
  }
  throw new Error(`Exceeded maximum storage pages for "${prefix}"`);
}

async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let index = 0;
  const count = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: count }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  }));
}

async function removeUnusedInBucket({
  db, bucket, used, now, dryRun,
}: {
  db: any; bucket: string; used: Set<string>; now: number; dryRun: boolean;
}): Promise<CleanupStats> {
  const storage = db.storage.from(bucket);
  const rootEntries = await listStorageEntries(storage, "");
  const folders: string[] = [];
  const unused: string[] = [];
  let scanned = 0;
  let errors = 0;

  const inspectFile = (path: string, entry: StorageEntry) => {
    scanned++;
    const created = Date.parse(entry.created_at || "");
    if (Number.isFinite(created) && now - created > GRACE_MS && !used.has(path)) unused.push(path);
  };

  for (const entry of rootEntries) {
    if (isFolder(entry)) folders.push(entry.name);
    else inspectFile(entry.name, entry);
  }

  await runWithConcurrency(folders, LIST_CONCURRENCY, async (folder) => {
    try {
      const files = await listStorageEntries(storage, folder);
      for (const file of files) {
        if (!isFolder(file)) inspectFile(`${folder}/${file.name}`, file);
      }
    } catch (error) {
      // Skip only the failed folder; never delete from a partial listing.
      errors++;
      console.error(`[maintenance] bucket=${bucket} folder=${folder} list failed:`, error);
    }
  });

  let removed = 0;
  if (!dryRun) {
    for (let i = 0; i < unused.length; i += REMOVE_BATCH_SIZE) {
      const chunk = unused.slice(i, i + REMOVE_BATCH_SIZE);
      const { error } = await storage.remove(chunk);
      if (error) {
        errors++;
        console.error(`[maintenance] bucket=${bucket} remove failed:`, error);
        continue;
      }
      removed += chunk.length;
    }
  }

  console.log(`[maintenance] bucket=${bucket} referenced=${used.size} scanned=${scanned} unused=${unused.length} removed=${removed} errors=${errors} dryRun=${dryRun}`);
  return { referenced: used.size, scanned, unused: unused.length, removed, errors };
}

async function cleanupCovers(db: any, now: number, dryRun: boolean) {
  const used = await collectUsedCovers(db);
  return removeUnusedInBucket({ db, bucket: COVERS, used, now, dryRun });
}

async function cleanupAvatars(db: any, now: number, dryRun: boolean) {
  const used = await collectUsedAvatars(db);
  return removeUnusedInBucket({ db, bucket: AVATARS, used, now, dryRun });
}

/**
 * Cover photos that no gathering or draft uses, older than two days: uploaded and then replaced,
 * or for a listing that was never published. Their card-sized copies go with them.
 */
export async function removeUnusedCovers(db = adminDb(), now = Date.now()) {
  const stats = await cleanupCovers(db, now, false);
  if (stats.errors > 0) throw new Error(`Cover cleanup finished with ${stats.errors} error(s)`);
  return stats.removed;
}

/** Profile photos that no account references, older than two days. */
export async function removeUnusedAvatars(db = adminDb(), now = Date.now()) {
  const stats = await cleanupAvatars(db, now, false);
  if (stats.errors > 0) throw new Error(`Avatar cleanup finished with ${stats.errors} error(s)`);
  return stats.removed;
}

/**
 * Deletes every object directly inside `folder` in `bucket`, listing at offset 0 on each pass so
 * removals never shift offsets and folders with more than 1,000 files are fully emptied.
 */
export async function emptyStorageFolder(db: any, bucket: string, folder: string) {
  const storage = db.storage.from(bucket);
  let removed = 0;
  let previousBatch = new Set<string>();
  for (let page = 0; page < MAX_STORAGE_PAGES; page++) {
    const { data, error } = await storage.list(folder, {
      limit: STORAGE_PAGE_SIZE, offset: 0, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Storage list failed for "${bucket}/${folder}": ${error.message || "unknown error"}`);
    const paths = ((data || []) as StorageEntry[])
      .filter((entry) => !isFolder(entry) && Boolean(entry.name))
      .map((entry) => `${folder}/${entry.name}`);
    if (!paths.length) return removed;
    if (paths.every((path) => previousBatch.has(path))) {
      throw new Error(`Storage folder "${bucket}/${folder}" did not shrink after deletion`);
    }
    previousBatch = new Set(paths);
    for (let i = 0; i < paths.length; i += REMOVE_BATCH_SIZE) {
      const chunk = paths.slice(i, i + REMOVE_BATCH_SIZE);
      const { error: removeError } = await storage.remove(chunk);
      if (removeError) {
        throw new Error(`Storage remove failed for "${bucket}/${folder}": ${removeError.message || "unknown error"}`);
      }
      removed += chunk.length;
    }
  }
  throw new Error(`Exceeded maximum iterations emptying "${bucket}/${folder}"`);
}

async function readDryRun(req: NextRequest): Promise<boolean> {
  const text = await req.text().catch(() => "");
  if (!text.trim()) return false;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiFailure("Invalid JSON body", 400);
  }
  return Boolean(body && typeof body === "object" && !Array.isArray(body) && (body as { dryRun?: unknown }).dryRun === true);
}

/** POST /maintenance — woken once a day by the database schedule. Accepts optional { dryRun: true }. */
export async function maintenanceRoute(req: NextRequest, db?: any, now = Date.now()) {
  try {
    requireCronSecret(req);
    const dryRun = await readDryRun(req);
    const client = db ?? adminDb();
    const [coversResult, avatarsResult] = await Promise.allSettled([
      cleanupCovers(client, now, dryRun),
      cleanupAvatars(client, now, dryRun),
    ]);
    const failures: unknown[] = [];
    if (coversResult.status === "rejected") failures.push(coversResult.reason);
    else if (coversResult.value.errors > 0) failures.push(new Error(`Cover cleanup finished with ${coversResult.value.errors} error(s)`));
    if (avatarsResult.status === "rejected") failures.push(avatarsResult.reason);
    else if (avatarsResult.value.errors > 0) failures.push(new Error(`Avatar cleanup finished with ${avatarsResult.value.errors} error(s)`));
    if (failures.length) {
      for (const failure of failures) {
        console.error("[maintenance]", failure);
        reportError(failure, "maintenance");
      }
      return fail(failures[0]);
    }
    const covers = (coversResult as PromiseFulfilledResult<CleanupStats>).value;
    const avatars = (avatarsResult as PromiseFulfilledResult<CleanupStats>).value;
    if (dryRun) {
      return ok({
        removedCovers: 0,
        removedAvatars: 0,
        dryRun: true,
        wouldRemoveCovers: covers.unused,
        wouldRemoveAvatars: avatars.unused,
      });
    }
    return ok({ removedCovers: covers.removed, removedAvatars: avatars.removed });
  } catch (error) { return fail(error); }
}
