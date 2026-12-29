import { test } from "node:test";
import assert from "node:assert/strict";
import { allRows } from "../server/production/config";

test("allRows collects past the 1,000 rows the database gives at once", async () => {
  const table = Array.from({ length: 2300 }, (_, id) => ({ id }));
  const got = await allRows(async (from, to) => ({ data: table.slice(from, Math.min(to + 1, from + 1000)), error: null }));
  assert.deepEqual(got, table);
  await assert.rejects(allRows(async () => ({ data: null, error: { message: "down" } })));
});
