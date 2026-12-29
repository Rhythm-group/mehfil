import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { readReport, reportEmail, reportText, sendReportAlert } from "../server/production/reports";
import { reportPerson } from "../server/production/people";
import { submitReport } from "../server/production/operations";
import { submitGrievance } from "../server/production/grievances";

test("a report needs a reason from the list, and words only for something else", () => {
  assert.deepEqual(readReport({ category: "money", reason: "" }, "person"), { label: "Asking for money", details: "" });
  assert.deepEqual(readReport({ category: "fake" }, "gathering"), { label: "Fake gathering", details: "" });
  assert.deepEqual(readReport({ reason: " From an older page " }, "person"), { label: "Something else", details: "From an older page" });
  for (const bad of [{}, null, { category: "other", reason: "  " }, { category: "toString" }, { category: 3 }, { category: "fake", reason: "x".repeat(2001) }]) {
    assert.throws(() => readReport(bad, "person"), (e: any) => e.status === 400);
  }
  assert.equal(reportText({ label: "Harassment", details: "Twice now" }, "Hey"), 'Harassment\n\nTwice now\n\nReported message: "Hey"');
});

/** Tables by name, filtered by eq. */
function fakeDb(tables: Record<string, any[]>) {
  const saved: any[] = [];
  const db = { from: (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let row: any = null;
    const chain: any = {
      select: () => chain, eq: (c: string, v: unknown) => { filters.push([c, v]); return chain; },
      insert: (r: any) => { row = { id: "r1", ...r }; saved.push({ table, ...r }); return chain; },
      maybeSingle: async () => ({ data: (tables[table] || []).find((r) => filters.every(([c, v]) => r[c] === v)) ?? null, error: null }),
      single: async () => ({ data: row, error: null }),
    };
    return chain;
  }, rpc: async () => ({ data: true, error: null }) };
  return { db, saved };
}

test("reporting a chat message saves its text and gathering, only for people in that room", async () => {
  const tables = {
    users: [{ id: "bad" }, { id: "other" }],
    messages: [{ id: "m1", event_id: "e1", user_id: "bad", text: "Send me 500 first" }],
    events: [{ id: "e1", host_id: "host" }],
    requests: [{ id: "q1", event_id: "e1", user_id: "guest", status: "approved" }, { id: "q2", event_id: "e1", user_id: "waiting", status: "pending" }],
  };
  const send = async (from: string, about: string, body: object) => {
    const { db, saved } = fakeDb(tables);
    const alerts: any[] = [];
    const res = await reportPerson(new NextRequest(`http://localhost/api/v1/people/${about}/report`, { method: "POST", body: JSON.stringify(body) }), about, {
      db: () => db, currentUser: async () => ({ id: from, phone: "+919000000001" }), takeAction: async () => undefined, alertTeam: (a) => { alerts.push(a); },
    });
    return { status: res.status, saved, alerts };
  };
  const body = { category: "money", reason: "", messageId: "m1" };
  for (const from of ["guest", "host"]) {
    const { status, saved, alerts } = await send(from, "bad", body);
    assert.equal(status, 201);
    const text = 'Asking for money\n\nReported message: "Send me 500 first"';
    assert.deepEqual(saved, [{ table: "reports", user_id: from, target_user_id: "bad", event_id: "e1", reason: text }]);
    assert.deepEqual(alerts, [{ id: "r1", label: "Asking for money", text, reporterId: from, personId: "bad", eventId: "e1" }]);
  }
  // Someone outside the room, still waiting, naming the wrong person or a made-up message learns nothing.
  for (const [from, about, id] of [["stranger", "bad", "m1"], ["waiting", "bad", "m1"], ["guest", "other", "m1"], ["guest", "bad", "nope"], ["guest", "bad", "x,y)"]]) {
    const { status, saved, alerts } = await send(from, about, { ...body, messageId: id });
    assert.deepEqual([status, saved.length, alerts.length], [404, 0, 0], `${from} ${about} ${id}`);
  }
  const plain = await send("stranger", "bad", { category: "fake", reason: "Photos of someone else" });
  assert.equal(plain.status, 201);
  assert.equal("event_id" in plain.saved[0], false);
});

test("reports about gatherings and public concerns also alert the team", async () => {
  const { db } = fakeDb({ events: [{ id: "e1", status: "published" }] });
  const alerts: any[] = [];
  const alertTeam = (a: any) => { alerts.push(a); };
  const res = await submitReport(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ category: "unsafe", reason: "Too crowded" }) }), "e1",
    { db: () => db, currentUser: async () => ({ id: "guest", phone: "+919000000001" }), takeAction: async () => undefined, alertTeam });
  assert.equal(res.status, 201);
  assert.deepEqual(alerts.pop(), { id: "r1", label: "Felt unsafe", text: "Felt unsafe\n\nToo crowded", reporterId: "guest", eventId: "e1" });
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-service-key";
  const concern = await submitGrievance(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ name: "Asha", email: "asha@example.com", kind: "privacy", details: "My photo is used without asking me first." }) }), db, alertTeam);
  assert.equal(concern.status, 201);
  assert.deepEqual(alerts.pop(), { id: "r1", label: "Privacy", text: "My photo is used without asking me first." });
});

test("the alert email names both people, links to the profile and is safe to open", () => {
  const { subject, html, text } = reportEmail("https://mehfil.example", { id: "r1", label: "Harassment", text: 'Harassment\n\n<img src=x onerror="alert(1)">', reporterId: "a", personId: "b", eventId: "e1" },
    { reporter: "Asha R.", person: "Kabir S.", event: { title: "Chess <b>", date: "2027-01-02" } });
  assert.equal(subject, "New report: Harassment");
  assert.match(text, /Asha R\. reported Kabir S\. It's about the gathering "Chess <b>"/);
  assert.match(text, /https:\/\/mehfil\.example\/u\/b/);
  assert.doesNotMatch(html, /<img src=x|<b>|Email settings/);
  assert.doesNotMatch(text, /Email settings/);
});

test("alerts go only to the private inbox, are retried, and are skipped when it isn't set", async () => {
  const keep = { ...process.env };
  const realFetch = globalThis.fetch;
  const realError = console.error;
  Object.assign(process.env, { MEHFIL_SITE_URL: "https://mehfil.example", MEHFIL_EMAIL_SECRET: "x".repeat(40), RESEND_API_KEY: "k", MEHFIL_EMAIL_FROM: "Mehfil <a@mehfil.example>", MEHFIL_REPORTS_EMAIL: "team@mehfil.example" });
  const db = { from: (table: string) => ({ select: () => ({ in: async () => ({ data: [{ id: "a", name: "Asha Rao" }, { id: "b", name: "Kabir Shah" }] }), eq: () => ({ maybeSingle: async () => ({ data: table === "events" ? { title: "Chess", date: "2027-01-02" } : null }) }) }) }) };
  const alert = { id: "r1", label: "Harassment", text: "Harassment", reporterId: "a", personId: "b", eventId: "e1" };
  const mails: any[] = [];
  try {
    globalThis.fetch = (async (_url: string, init: RequestInit) => { mails.push(JSON.parse(String(init.body))); return new Response("", { status: mails.length === 1 ? 500 : 200 }); }) as typeof fetch;
    assert.equal(await sendReportAlert(alert, db), true);
    assert.equal(mails.length, 2);
    assert.deepEqual(mails[1].to, ["team@mehfil.example"]);
    assert.match(mails[1].text, /Asha R\. reported Kabir S\./);
    console.error = () => undefined;
    delete process.env.MEHFIL_REPORTS_EMAIL;
    assert.equal(await sendReportAlert(alert, db), false);
    assert.equal(mails.length, 2);
  } finally { process.env = keep; globalThis.fetch = realFetch; console.error = realError; }
});
