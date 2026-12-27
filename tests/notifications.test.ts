import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";

const EMAIL_ENV = {
  RESEND_API_KEY: "re_test", MEHFIL_EMAIL_FROM: "Mehfil <updates@mehfil.example>",
  MEHFIL_EMAIL_SECRET: "a-test-secret-that-is-at-least-32-characters", MEHFIL_SITE_URL: "https://mehfil.example",
};

async function withEnv<T>(env: Record<string, string | undefined>, run: () => Promise<T> | T): Promise<T> {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.entries(env).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  try { return await run(); } finally {
    Object.entries(saved).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  }
}

test("email stays off until every setting is present, including a long enough secret", async () => {
  const { emailEnabled } = await import("../server/production/email");
  await withEnv({ ...EMAIL_ENV, RESEND_API_KEY: undefined }, () => assert.equal(emailEnabled(), false));
  await withEnv({ ...EMAIL_ENV, MEHFIL_EMAIL_SECRET: "short" }, () => assert.equal(emailEnabled(), false));
  await withEnv(EMAIL_ENV, () => assert.equal(emailEnabled(), true));
});

test("confirmation links work once signed, stop working when expired, tampered with or for an old address", async () => {
  const { emailVerificationToken, readVerificationToken } = await import("../server/production/email");
  await withEnv(EMAIL_ENV, () => {
    const now = Date.parse("2026-12-25T00:00:00Z");
    const token = emailVerificationToken("user-1", "Aanya@Example.com", now);
    const read = readVerificationToken(token, now + 86400_000);
    assert.equal(read?.userId, "user-1");
    assert.equal(read?.matches("aanya@example.com"), true, "case-insensitive");
    assert.equal(read?.matches("someone@else.com"), false, "address changed since");
    assert.equal(readVerificationToken(token, now + 4 * 86400_000), null, "expired after 3 days");
    assert.equal(readVerificationToken(token.replace("user-1", "user-2"), now), null, "tampered");
    assert.equal(readVerificationToken("nonsense", now), null);
  });
});

test("unsubscribe links are tied to a user and one kind of email", async () => {
  const { unsubscribeToken, readUnsubscribeToken } = await import("../server/production/email");
  const { CATEGORY_LABELS } = await import("../lib/notification-copy");
  await withEnv(EMAIL_ENV, () => {
    for (const category of Object.keys(CATEGORY_LABELS) as Array<keyof typeof CATEGORY_LABELS>) {
      const token = unsubscribeToken("user-1", category);
      assert.deepEqual(readUnsubscribeToken(token), { userId: "user-1", category });
    }
    const token = unsubscribeToken("user-1", "reminders");
    assert.deepEqual(readUnsubscribeToken(token), { userId: "user-1", category: "reminders" });
    assert.equal(readUnsubscribeToken(token.replace("reminders", "updates")), null, "can't switch the category");
    assert.equal(readUnsubscribeToken(token.replace("user-1", "user-2")), null, "can't switch the user");
    assert.equal(readUnsubscribeToken("user-1.everything.sig"), null);
    assert.equal(readUnsubscribeToken("user-1.__proto__.sig"), null);
  });
});

test("Resend webhooks are accepted only with a valid, recent Svix signature", async () => {
  const { verifyWebhook } = await import("../server/production/email");
  const key = Buffer.from("webhook-test-key");
  const secret = `whsec_${key.toString("base64")}`;
  const body = JSON.stringify({ type: "email.bounced", data: { to: ["a@example.com"] } });
  const now = Date.parse("2026-12-25T00:00:00Z");
  const timestamp = String(Math.floor(now / 1000));
  const signature = createHmac("sha256", key).update(`msg_1.${timestamp}.${body}`).digest("base64");
  await withEnv({ RESEND_WEBHOOK_SECRET: secret }, () => {
    assert.equal(verifyWebhook(body, { id: "msg_1", timestamp, signature: `v1,${signature}` }, now), true);
    assert.equal(verifyWebhook(body, { id: "msg_1", timestamp, signature: `v1,bad v1,${signature}` }, now), true, "any listed signature may match");
    assert.equal(verifyWebhook(body.replace("bounced", "delivered"), { id: "msg_1", timestamp, signature: `v1,${signature}` }, now), false);
    assert.equal(verifyWebhook(body, { id: "msg_1", timestamp, signature: `v1,${signature}` }, now + 10 * 60_000), false, "replayed late");
  });
  await withEnv({ RESEND_WEBHOOK_SECRET: undefined }, () =>
    assert.equal(verifyWebhook(body, { id: "msg_1", timestamp, signature: `v1,${signature}` }, now), false));
});

test("emails go out with an idempotency key and one-click unsubscribe, and only server trouble is retried", async () => {
  const { sendEmail } = await import("../server/production/email");
  const realFetch = globalThis.fetch;
  const calls: Array<{ headers: Headers; body: any }> = [];
  let status = 200;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    calls.push({ headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return new Response("{}", { status });
  }) as typeof fetch;
  try {
    await withEnv(EMAIL_ENV, async () => {
      const message = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", idempotencyKey: "notice-1", unsubscribeUrl: "https://mehfil.example/u" };
      assert.deepEqual(await sendEmail(message), { ok: true });
      assert.equal(calls[0].headers.get("Idempotency-Key"), "notice-1");
      assert.equal(calls[0].body.headers["List-Unsubscribe"], "<https://mehfil.example/u>");
      assert.equal(calls[0].body.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
      assert.equal(calls[0].body.from, EMAIL_ENV.MEHFIL_EMAIL_FROM);
      status = 429;
      assert.equal((await sendEmail(message) as { retry: boolean }).retry, true);
      status = 503;
      assert.equal((await sendEmail(message) as { retry: boolean }).retry, true);
      status = 422;
      assert.equal((await sendEmail(message) as { retry: boolean }).retry, false, "a rejected address is not retried");
    });
    await withEnv({ RESEND_API_KEY: undefined }, async () => {
      const before = calls.length;
      assert.equal((await sendEmail({ to: "a@example.com", subject: "s", html: "h", text: "t" })).ok, false);
      assert.equal(calls.length, before, "nothing is sent without configuration");
    });
  } finally { globalThis.fetch = realFetch; }
});

test("email content is escaped, so a gathering title can't inject markup", async () => {
  const { renderEmail } = await import("../server/production/email-templates");
  const email = renderEmail({
    title: `You're in: <img src=x onerror=alert(1)>`, body: "A & B", cta: { label: "View", url: "https://mehfil.example/r/1?a=1&b=2" },
    reason: "Because.", settingsUrl: "https://mehfil.example/signin/", unsubscribe: { url: "https://mehfil.example/email/unsubscribe/?token=t", category: "reminders" },
  });
  assert.ok(!email.html.includes("<img src=x"), "markup is escaped");
  assert.ok(email.html.includes(`src="https://mehfil.example/icons/logo-email.png"`), "the logo loads from our own site");
  assert.ok(email.html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(email.html.includes("https://mehfil.example/r/1?a=1&amp;b=2"));
  assert.ok(email.html.includes("Stop reminders before a gathering"));
  assert.match(email.text, /View: https:\/\/mehfil\.example\/r\/1\?a=1&b=2/);
  assert.equal(email.subject, `You're in: <img src=x onerror=alert(1)>`, "the subject is plain text");
});

test("notice wording covers bundles, summaries and where each notice leads", async () => {
  const { noticeCopy, noticeDetails } = await import("../lib/notification-copy");
  const data = { eventTitle: "Chess evening", eventDate: "2026-12-31", eventTime: "18:00", area: "Kothrud", city: "Pune" };
  assert.equal(noticeCopy("host_new_request", { ...data, count: 1 }).title, "New request for Chess evening");
  assert.equal(noticeCopy("host_new_request", { ...data, count: 3 }).title, "3 new requests for Chess evening");
  assert.equal(noticeCopy("host_summary", { ...data, confirmed: 1, pending: 2 }).body.startsWith("1 guest confirmed, 2 requests waiting for you."), true);
  assert.equal(noticeCopy("reminder_day", data).view, "pass");
  assert.equal(noticeCopy("declined", data).view, "discover");
  assert.equal(noticeCopy("reminder_eve", data).category, "reminders");
  assert.equal(noticeCopy("host_full", data).category, "hostAlerts");
  assert.equal(noticeCopy("approved", data).category, "updates");
  assert.equal(noticeDetails(data), "Thu, 31 Dec · 6 pm IST · Kothrud, Pune");
});

test("notification and email routes refuse what they should, before touching the database", async () => {
  const send = await import("../app/api/v1/notifications/send/route");
  const read = await import("../app/api/v1/notifications/read/route");
  const verifyRequest = await import("../app/api/v1/users/me/email-verification/route");
  const confirm = await import("../app/api/v1/email/verify/route");
  const unsubscribe = await import("../app/api/v1/email/unsubscribe/route");
  const webhook = await import("../app/api/v1/email/webhook/route");
  type Init = ConstructorParameters<typeof NextRequest>[1];
  const post = (path: string, init: Init = {}) => new NextRequest(`http://localhost${path}`, { method: "POST", body: "{}", ...init });

  await withEnv({ MEHFIL_CRON_SECRET: "cron-secret-value" }, async () => {
    assert.equal((await send.POST(post("/api/v1/notifications/send"))).status, 401);
    assert.equal((await send.POST(post("/api/v1/notifications/send", { headers: { authorization: "Bearer wrong-secret-val" } }))).status, 401);
  });
  await withEnv({ MEHFIL_CRON_SECRET: undefined }, async () => {
    assert.equal((await send.POST(post("/api/v1/notifications/send", { headers: { authorization: "Bearer " } }))).status, 401, "no secret configured: closed");
  });
  assert.equal((await read.POST(post("/api/v1/notifications/read"))).status, 401);
  assert.equal((await verifyRequest.POST(post("/api/v1/users/me/email-verification"))).status, 401);
  await withEnv(EMAIL_ENV, async () => {
    const res = await confirm.GET(new NextRequest("http://localhost/api/v1/email/verify?token=forged.token.1.sig"));
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://mehfil.example/signin/?email=link-expired");
    assert.equal((await unsubscribe.POST(post("/api/v1/email/unsubscribe?token=forged", { body: "List-Unsubscribe=One-Click" }))).status, 400);
  });
  await withEnv({ RESEND_WEBHOOK_SECRET: "whsec_dGVzdA==" }, async () => {
    assert.equal((await webhook.POST(post("/api/v1/email/webhook", { body: '{"type":"email.bounced"}' }))).status, 401);
  });
});

/** A tiny SMTP server for tests: accepts one login and records what was sent. */
async function fakeSmtp(password: string) {
  const net = await import("node:net");
  const received: Array<{ auth: string; from: string; to: string; data: string }> = [];
  const sockets = new Set<import("node:net").Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let mail = { auth: "", from: "", to: "", data: "" };
    let inData = false;
    let buffer = "";
    socket.write("220 fake ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let at: number;
      while ((at = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (inData) {
          if (line === ".") { inData = false; received.push(mail); mail = { auth: mail.auth, from: "", to: "", data: "" }; socket.write("250 queued\r\n"); }
          else mail.data += `${line}\n`;
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) socket.write("250-fake\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (upper.startsWith("AUTH PLAIN")) {
          const [, user, pass] = Buffer.from(line.split(" ")[2] || "", "base64").toString().split("\u0000");
          if (pass === password) { mail.auth = user; socket.write("235 ok\r\n"); } else socket.write("535 5.7.8 Username and Password not accepted\r\n");
        } else if (upper.startsWith("MAIL FROM")) { mail.from = line; socket.write("250 ok\r\n"); }
        else if (upper.startsWith("RCPT TO")) { mail.to = line; socket.write("250 ok\r\n"); }
        else if (upper === "DATA") { inData = true; socket.write("354 go\r\n"); }
        else if (upper === "QUIT") { socket.write("221 bye\r\n"); socket.end(); }
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  // The sender keeps its pooled connection open; end it so the test doesn't wait for a timeout.
  return { port, received, close: () => { sockets.forEach((s) => s.destroy()); return new Promise((r) => server.close(r)); } };
}

const SMTP_ENV = { ...EMAIL_ENV, RESEND_API_KEY: undefined, MEHFIL_EMAIL_FROM: undefined, SMTP_HOST: "127.0.0.1", SMTP_USER: "mehfil.app@gmail.com", SMTP_PASSWORD: "abcd efgh ijkl mnop" };

test("email can go out through Gmail SMTP instead of Resend", async () => {
  const { emailConfig, emailEnabled } = await import("../server/production/email");
  // Gmail is the default server; the From defaults to the signed-in account.
  await withEnv({ ...SMTP_ENV, SMTP_HOST: undefined }, () => {
    const config = emailConfig();
    assert.equal(config?.transport, "smtp");
    assert.deepEqual(config?.transport === "smtp" && config.smtp, { host: "smtp.gmail.com", port: 465, secure: true, user: "mehfil.app@gmail.com", password: "abcdefghijklmnop" });
    assert.equal(config?.from, "Mehfil <mehfil.app@gmail.com>");
  });
  await withEnv({ ...SMTP_ENV, SMTP_PASSWORD: undefined }, () => assert.equal(emailEnabled(), false));
  // Resend wins when both are set.
  await withEnv({ ...SMTP_ENV, RESEND_API_KEY: "re_test", MEHFIL_EMAIL_FROM: "Mehfil <updates@mehfil.example>" }, () => assert.equal(emailConfig()?.transport, "resend"));
});

test("SMTP sends the message with one-click unsubscribe, and a wrong password isn't retried", async () => {
  const { sendEmail } = await import("../server/production/email");
  const smtp = await fakeSmtp("abcdefghijklmnop");
  try {
    await withEnv({ ...SMTP_ENV, SMTP_PORT: String(smtp.port) }, async () => {
      const sent = await sendEmail({ to: "guest@example.com", subject: "You're in", html: "<p>Hi</p>", text: "Hi", idempotencyKey: "notice-42", unsubscribeUrl: "https://mehfil.example/api/v1/email/unsubscribe/?token=t" });
      assert.deepEqual(sent, { ok: true });
      const [mail] = smtp.received;
      // Long headers may be wrapped onto the next line (RFC 5322 folding); unwrap them to check.
      mail.data = mail.data.replace(/\n[ \t]+/g, " ");
      assert.equal(mail.auth, "mehfil.app@gmail.com");
      assert.match(mail.to, /guest@example\.com/);
      assert.match(mail.data, /^Subject: You're in$/m);
      assert.match(mail.data, /^Message-ID: <notice-42@mehfil>$/mi);
      assert.match(mail.data, /^List-Unsubscribe: <https:\/\/mehfil\.example\/api\/v1\/email\/unsubscribe\/\?token=t>$/m);
      assert.match(mail.data, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
    });
    await withEnv({ ...SMTP_ENV, SMTP_PORT: String(smtp.port), SMTP_PASSWORD: "wrong-password" }, async () => {
      const failed = await sendEmail({ to: "guest@example.com", subject: "x", html: "x", text: "x" });
      assert.equal(failed.ok, false);
      assert.equal(!failed.ok && failed.retry, false);
    });
  } finally { await smtp.close(); }
});
