import crypto from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { adminDb, ApiFailure, dbResult } from "./config";
import { currentUser, ensureProfile } from "./auth";
import { fail, ok } from "./http";
import { requireCronSecret, sendQueuedSoon } from "./notifications";
import { reportError } from "./report-error";
import {
  authorizeUrl, cancelPaymentLink, chargeFor, createPaymentLink, decryptToken, encryptToken, exchangeCode, gatewayConfig,
  GatewayError, listRefunds, payToken, readPayToken, refreshTokens, refundPayment, revokeToken, verifyWebhookSignature, type GatewayConfig, type Tokens,
} from "./razorpay";

const STATE_COOKIE = "mehfil_rzp";
const SESSION_MINUTES = 10;
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const siteOrigin = (req: NextRequest) => (process.env.MEHFIL_SITE_URL?.trim() || req.nextUrl.origin).replace(/\/$/, "");
const site = () => (process.env.MEHFIL_SITE_URL?.trim() || "").replace(/\/$/, "");
const rows = (result: { data: any; error: any }) => dbResult({ data: result.data || [], error: result.error }) as any[];

function requireConfig() {
  const config = gatewayConfig();
  if (!config) throw new ApiFailure("Online payments aren't set up yet", 503);
  return config;
}

/** The pay-link address for a place, for emails. Null when online payments aren't set up. */
export function payLinkFor(requestId: string) {
  const config = gatewayConfig();
  const base = site();
  return config && base ? `${base}/api/v1/pay/${payToken(requestId, config.secret)}/` : null;
}

// ---------------------------------------------------------------------------
// Hosts connect their Razorpay account
// ---------------------------------------------------------------------------

/** GET /host/payments — whether online payments are available and this host's account is connected. */
export async function hostGatewayStatus(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const row = dbResult(await adminDb().from("host_gateway_accounts").select("account_id,status,mode,connected_at").eq("user_id", user.id).maybeSingle());
    const connected = row?.status === "connected";
    return ok({
      available: Boolean(gatewayConfig()), connected,
      account: connected ? `…${String(row.account_id).slice(-6)}` : null, mode: connected ? row.mode : null,
    });
  } catch (error) { return fail(error); }
}

/** POST /host/payments/connect — start connecting Razorpay (OAuth); answers with the address to open. */
export async function startGatewayConnect(req: NextRequest) {
  try {
    const config = requireConfig();
    const user = await currentUser(req);
    const profile = await ensureProfile(user);
    if (!profile.host_verified) throw new ApiFailure("Verify your identity before taking payments", 403);
    const db = adminDb();
    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = rows(await db.from("verification_sessions").select("state").eq("user_id", user.id).eq("provider", "razorpay").gte("created_at", since).limit(5));
    if (recent.length >= 5) throw new ApiFailure("Too many attempts. Try again in an hour.", 429);
    const state = crypto.randomBytes(32).toString("base64url");
    dbResult(await db.from("verification_sessions").insert({
      state, user_id: user.id, provider: "razorpay", code_verifier: "",
      expires_at: new Date(Date.now() + SESSION_MINUTES * 60_000).toISOString(),
    }));
    const redirectUri = `${siteOrigin(req)}/api/v1/host/payments/callback/`;
    const response = ok({ url: authorizeUrl(config, { state, redirectUri }) });
    // Bind the attempt to this browser, so a link someone else started can't connect their account to yours.
    response.cookies.set(STATE_COOKIE, sha256(state), {
      httpOnly: true, sameSite: "lax", secure: redirectUri.startsWith("https://"), path: "/api/v1/host/payments", maxAge: SESSION_MINUTES * 60,
    });
    return response;
  } catch (error) { return fail(error); }
}

/** Razorpay sends the host back here. Always answers with a redirect to Host studio. */
export async function completeGatewayConnect(req: NextRequest) {
  const origin = siteOrigin(req);
  const back = (result: "connected" | "cancelled" | "expired" | "mismatch" | "in_use" | "failed") => {
    const response = NextResponse.redirect(`${origin}/host/?payments=${result}`, 303);
    response.cookies.set(STATE_COOKIE, "", { path: "/api/v1/host/payments", maxAge: 0 });
    return response;
  };
  try {
    const config = gatewayConfig();
    if (!config) return back("failed");
    const state = req.nextUrl.searchParams.get("state") || "";
    const code = req.nextUrl.searchParams.get("code") || "";
    if (req.nextUrl.searchParams.get("error") || !code) return back("cancelled");
    if (!state || req.cookies.get(STATE_COOKIE)?.value !== sha256(state)) return back("mismatch");
    const db = adminDb();
    const claimed = dbResult(await db.from("verification_sessions").update({ used_at: new Date().toISOString() })
      .eq("state", state).eq("provider", "razorpay").is("used_at", null).gt("expires_at", new Date().toISOString()).select("*").maybeSingle());
    if (!claimed) return back("expired");
    const tokens = await exchangeCode(config, { code, redirectUri: `${origin}/api/v1/host/payments/callback/` });
    // One Razorpay account backs one Mehfil host.
    const other = dbResult(await db.from("host_gateway_accounts").select("user_id").eq("account_id", tokens.accountId).eq("status", "connected").maybeSingle());
    if (other && other.user_id !== claimed.user_id) {
      await revokeToken(config, tokens.accessToken).catch(() => undefined);
      return back("in_use");
    }
    dbResult(await db.from("host_gateway_accounts").upsert(sealed(config, claimed.user_id, tokens), { onConflict: "user_id" }));
    return back("connected");
  } catch (error) {
    console.error("[payments] connect failed:", error instanceof Error ? error.message : "unknown error");
    reportError(error, "payments");
    return back("failed");
  }
}

function sealed(config: GatewayConfig, userId: string, tokens: Tokens) {
  return {
    user_id: userId, provider: "razorpay", account_id: tokens.accountId, mode: config.mode,
    access_token_enc: encryptToken(tokens.accessToken, config.secret), refresh_token_enc: encryptToken(tokens.refreshToken, config.secret),
    public_token: tokens.publicToken || null, expires_at: tokens.expiresAt.toISOString(), refresh_expires_at: tokens.refreshExpiresAt.toISOString(),
    status: "connected", refreshing_at: null, connected_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
}

/** POST /host/payments/disconnect — refused while guests' online payments are still in play. */
export async function disconnectGateway(req: NextRequest) {
  try {
    const user = await currentUser(req);
    const db = adminDb();
    const open = rows(await db.from("requests").select("id, event:events!inner(host_id,status,date)")
      .eq("event.host_id", user.id).not("payment_link_id", "is", null)
      .in("payment_status", ["due", "received", "refund_due", "refund_pending"]).limit(1));
    if (open.length) throw new ApiFailure("Guests have online payments or refunds in progress for your gatherings. Disconnect after they're settled.", 409);
    const row = dbResult(await db.from("host_gateway_accounts").select("*").eq("user_id", user.id).maybeSingle());
    if (row?.status === "connected") {
      const config = gatewayConfig();
      if (config) await revokeToken(config, decryptToken(row.access_token_enc, config.secret)).catch(() => undefined);
      dbResult(await db.from("host_gateway_accounts").update({ status: "revoked", updated_at: new Date().toISOString() }).eq("user_id", user.id));
    }
    return ok({ connected: false });
  } catch (error) { return fail(error); }
}

/** Whether a host can take online payments now (create and edit check this for online modes). */
export async function hostCanTakePayments(hostId: string) {
  if (!gatewayConfig()) return false;
  const row = dbResult(await adminDb().from("host_gateway_accounts").select("status").eq("user_id", hostId).maybeSingle());
  return row?.status === "connected";
}

/** A host's access token, refreshed first if it's close to expiring. */
async function hostToken(config: GatewayConfig, hostId: string) {
  const db = adminDb();
  const row = dbResult(await db.from("host_gateway_accounts").select("*").eq("user_id", hostId).maybeSingle());
  if (!row || row.status !== "connected") throw new ApiFailure("The host can't take online payments right now", 409);
  if (Date.parse(row.expires_at) - Date.now() > 3 * 86400_000) return { token: decryptToken(row.access_token_enc, config.secret), accountId: row.account_id as string };
  return { token: await refreshHost(config, row), accountId: row.account_id as string };
}

async function refreshHost(config: GatewayConfig, row: any) {
  const db = adminDb();
  // One refresh at a time: Razorpay retires the old refresh token as soon as a new one is issued.
  const claimed = dbResult(await db.from("host_gateway_accounts").update({ refreshing_at: new Date().toISOString() })
    .eq("user_id", row.user_id).eq("refresh_token_enc", row.refresh_token_enc)
    .or(`refreshing_at.is.null,refreshing_at.lt.${new Date(Date.now() - 60_000).toISOString()}`).select("user_id").maybeSingle());
  if (!claimed) {
    const fresh = dbResult(await db.from("host_gateway_accounts").select("access_token_enc").eq("user_id", row.user_id).single());
    return decryptToken(fresh.access_token_enc, config.secret);
  }
  try {
    const tokens = await refreshTokens(config, decryptToken(row.refresh_token_enc, config.secret), row.account_id);
    dbResult(await db.from("host_gateway_accounts").update(sealed(config, row.user_id, tokens)).eq("user_id", row.user_id));
    return tokens.accessToken;
  } catch (error) {
    // A refused refresh means the host must connect again.
    if (error instanceof GatewayError && error.status >= 400 && error.status < 500) {
      dbResult(await db.from("host_gateway_accounts").update({ status: "revoked", refreshing_at: null, updated_at: new Date().toISOString() }).eq("user_id", row.user_id));
      throw new ApiFailure("The host needs to reconnect Razorpay", 409);
    }
    dbResult(await db.from("host_gateway_accounts").update({ refreshing_at: null }).eq("user_id", row.user_id));
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Paying: a payment link on the host's account, made when the guest asks to pay
// ---------------------------------------------------------------------------
const PLACE = "id,event_id,user_id,status,companion_of,seats,payment_status,payment_online,payment_due_at,payment_link_id,payment_link_url,payment_link_seq,payment_link_cancelled_at,payment_charge_paise,gateway_account_id,event:events(id,title,date,time,status,host_id),guest:users!user_id(name,email,phone)";

const startOf = (event: { date: string; time: string }) => Date.parse(`${event.date}T${event.time}:00+05:30`);

/** The payment page for a place, making (or remaking) the link if needed. Null when nothing is due. */
async function ensureLink(requestId: string, config: GatewayConfig): Promise<string | null> {
  const db = adminDb();
  const load = async () => dbResult(await db.from("requests").select(PLACE).eq("id", requestId).maybeSingle());
  let place = await load();
  if (!place || place.companion_of || place.status !== "approved" || place.payment_status !== "due" || !(place.payment_online > 0)) return null;
  const event = place.event;
  if (!event || event.status !== "published" || startOf(event) <= Date.now()) return null;
  const { token, accountId } = await hostToken(config, event.host_id);
  const { feePaise, chargePaise } = chargeFor(place.payment_online, config.feePercent);
  const current = () => place.payment_link_id && !place.payment_link_cancelled_at && place.payment_charge_paise === chargePaise && place.gateway_account_id === accountId;
  if (current()) return place.payment_link_url;

  // One link at a time per place, even if the guest taps twice.
  const claimed = dbResult(await db.from("requests").update({ payment_link_claimed_at: new Date().toISOString() }).eq("id", requestId)
    .or(`payment_link_claimed_at.is.null,payment_link_claimed_at.lt.${new Date(Date.now() - 30_000).toISOString()}`).select("id").maybeSingle());
  if (!claimed) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    place = await load();
    if (current()) return place.payment_link_url;
    throw new ApiFailure("Your payment page is being prepared. Try again in a moment.", 409);
  }
  try {
    if (place.payment_link_id && !place.payment_link_cancelled_at) {
      // The amount changed (a +1 joined or left, or the price was lowered): retire the old link.
      await cancelPaymentLink(token, place.payment_link_id).catch(() => undefined);
    }
    // Reserve the link number first, so a retry after a failed save never reuses Razorpay's
    // reference id (which must be unique), even if the earlier link was created.
    const seq = (place.payment_link_seq || 0) + 1;
    dbResult(await db.from("requests").update({ payment_link_seq: seq }).eq("id", requestId));
    const due = place.payment_due_at ? Date.parse(place.payment_due_at) : startOf(event) - 3600_000;
    const expireBy = Math.floor(Math.max(due, Date.now() + 16 * 60_000) / 1000);
    const link = await createPaymentLink(token, {
      amountPaise: chargePaise,
      description: `${event.title} · ${event.date} · Mehfil`,
      referenceId: `${requestId.slice(0, 36)}-${seq}`,
      expireBy,
      callbackUrl: `${site() || "https://mehfil.app"}/r/${encodeURIComponent(event.id)}/?payment=done`,
      customer: {
        name: place.guest?.name || "Guest",
        ...(place.guest?.email && !String(place.guest.email).endsWith("@placeholder.invalid") ? { email: place.guest.email } : {}),
        ...(place.guest?.phone ? { contact: String(place.guest.phone) } : {}),
      },
      notes: { mehfil_request: requestId, mehfil_event: event.id },
    });
    dbResult(await db.from("requests").update({
      payment_link_id: link.id, payment_link_url: link.url, payment_link_seq: seq, payment_link_cancelled_at: null, payment_link_claimed_at: null,
      payment_charge_paise: chargePaise, payment_fee_paise: feePaise, gateway_account_id: accountId, updated_at: new Date().toISOString(),
    }).eq("id", requestId).eq("payment_status", "due"));
    return link.url;
  } catch (error) {
    dbResult(await db.from("requests").update({ payment_link_claimed_at: null }).eq("id", requestId));
    if (error instanceof GatewayError) {
      reportError(error, "payments");
      throw new ApiFailure("Payments are unavailable right now. Try again in a few minutes.", 502);
    }
    throw error;
  }
}

/** POST /events/:id/checkout — the signed-in guest's payment page for this gathering. */
export async function checkout(req: NextRequest, eventId: string) {
  try {
    const config = requireConfig();
    const user = await currentUser(req);
    const place = dbResult(await adminDb().from("requests").select("id").eq("event_id", eventId).eq("user_id", user.id).is("companion_of", null).maybeSingle());
    if (!place) throw new ApiFailure("No payment is due for this place", 409);
    const url = await ensureLink(place.id, config);
    if (!url) throw new ApiFailure("No payment is due for this place", 409);
    return ok({ url });
  } catch (error) { return fail(error); }
}

/** GET /pay/:token — from an email: straight to the guest's payment page (or back to the gathering). */
export async function payFromEmail(req: NextRequest, token: string) {
  const config = gatewayConfig();
  const origin = siteOrigin(req);
  const requestId = config ? readPayToken(token, config.secret) : null;
  if (!config || !requestId) return NextResponse.redirect(`${origin}/events/`, 303);
  try {
    const url = await ensureLink(requestId, config);
    if (url) return NextResponse.redirect(url, 303);
  } catch (error) {
    if (!(error instanceof ApiFailure)) reportError(error, "payments");
  }
  const place = dbResult(await adminDb().from("requests").select("event_id").eq("id", requestId).maybeSingle());
  return NextResponse.redirect(place ? `${origin}/r/${encodeURIComponent(place.event_id)}/?payment=check` : `${origin}/events/`, 303);
}

// ---------------------------------------------------------------------------
// Razorpay webhooks (configured on the Mehfil app in the partner dashboard)
// ---------------------------------------------------------------------------

/** POST /payments/webhook */
export async function gatewayWebhook(req: NextRequest) {
  const config = gatewayConfig();
  if (!config) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 1_000_000 || !verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"), config.webhookSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let body: any;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const db = adminDb();
  const eventId = req.headers.get("x-razorpay-event-id") || sha256(raw);
  try {
    const seen = dbResult(await db.from("gateway_events").select("event_id").eq("event_id", eventId).maybeSingle());
    if (seen) return NextResponse.json({ ok: true, duplicate: true });
    await handleEvent(config, body);
    // Recorded only once handled, so a failure is retried by Razorpay.
    const { error } = await db.from("gateway_events").insert({ event_id: eventId, event: String(body.event || "unknown").slice(0, 80) });
    if (error && error.code !== "23505") dbResult({ data: null, error });
    sendQueuedSoon();
    return NextResponse.json({ ok: true });
  } catch (error) {
    reportError(error, "payments-webhook");
    console.error("[payments] webhook failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Not processed" }, { status: 500 });
  }
}

async function handleEvent(config: GatewayConfig, body: any) {
  const db = adminDb();
  const event = String(body.event || "");
  const accountId = typeof body.account_id === "string" ? body.account_id : "";
  if (event === "payment_link.paid") {
    const link = body.payload?.payment_link?.entity;
    const payment = body.payload?.payment?.entity;
    if (!link?.id || !payment?.id || !Number.isInteger(payment.amount)) return;
    const paid = async () => dbResult(await (db as any).rpc("mehfil_gateway_paid", {
      p_link_id: link.id, p_payment_id: payment.id, p_paid_paise: payment.amount, p_account_id: accountId,
    })) as string;
    let outcome = await paid();
    if (outcome === "ignored") {
      // A link Mehfil created but couldn't record (or an older link for the same place): recognise it
      // by the place in its notes, but only on that gathering's host's connected Razorpay account.
      const requestId = typeof link.notes?.mehfil_request === "string" ? link.notes.mehfil_request : "";
      const place = requestId ? dbResult(await db.from("requests").select("id,payment_link_id,gateway_payment_id,event:events(host_id)").eq("id", requestId).maybeSingle()) : null;
      const host = place?.event?.host_id ? dbResult(await db.from("host_gateway_accounts").select("account_id").eq("user_id", place.event.host_id).maybeSingle()) : null;
      if (place && accountId && host?.account_id === accountId && place.payment_link_id !== link.id) {
        if (place.gateway_payment_id) {
          // Already paid through another link: this payment goes straight back.
          const { token } = await hostToken(config, place.event.host_id);
          await refundPayment(token, payment.id, payment.amount, { mehfil_request: place.id, reason: "duplicate payment" });
          return;
        }
        dbResult(await db.from("requests").update({
          payment_link_id: link.id, gateway_account_id: accountId, payment_charge_paise: payment.amount, payment_link_cancelled_at: null,
        }).eq("id", place.id).is("gateway_payment_id", null));
        outcome = await paid();
      }
    }
    if (outcome === "extra") {
      // The place was already paid (two payments on one link): send this one straight back.
      const place = dbResult(await db.from("requests").select("id, event:events(host_id)").eq("payment_link_id", link.id).maybeSingle());
      if (place?.event?.host_id) {
        const { token } = await hostToken(config, place.event.host_id);
        await refundPayment(token, payment.id, payment.amount, { mehfil_request: place.id, reason: "duplicate payment" });
      }
    }
    if (outcome === "refund") after(() => runPaymentWork(config).catch((error) => reportError(error, "payments")));
    return;
  }
  if (event === "refund.processed" || event === "refund.failed") {
    const refund = body.payload?.refund?.entity;
    if (!refund?.id) return;
    dbResult(await (db as any).rpc("mehfil_gateway_refund_result", {
      p_refund_id: refund.id, p_ok: event === "refund.processed",
      p_error: event === "refund.failed" ? String(refund.error_description || refund.status || "Refund failed").slice(0, 300) : null,
    }));
    return;
  }
  if (event === "account.app.authorization_revoked" && accountId) {
    dbResult(await db.from("host_gateway_accounts").update({ status: "revoked", updated_at: new Date().toISOString() }).eq("account_id", accountId));
  }
}

// ---------------------------------------------------------------------------
// Background work: retire stale links, send refunds owed, keep tokens fresh
// ---------------------------------------------------------------------------

/** POST /payments/sync — woken by the database schedule when there's payment work. */
export async function syncPayments(req: NextRequest) {
  try {
    requireCronSecret(req);
    const config = requireConfig();
    return ok(await runPaymentWork(config));
  } catch (error) { return fail(error); }
}

/** After an action that may owe a refund or retire a link, do the payment work once the response is out. */
export function paymentWorkSoon() {
  const config = gatewayConfig();
  if (!config) return;
  after(async () => {
    try { await runPaymentWork(config); } catch (error) { reportError(error, "payments"); }
  });
}

async function runPaymentWork(config: GatewayConfig) {
  const db = adminDb();
  const done = { linksCancelled: 0, refundsSent: 0, refundsFailed: 0, tokensRefreshed: 0 };

  // 1. Links nobody should pay any more (place released, given up, or paid by cash).
  const stale = rows(await db.from("requests").select("id,payment_link_id,status,payment_status,event:events(host_id)")
    .not("payment_link_id", "is", null).is("payment_link_cancelled_at", null).is("gateway_payment_id", null)
    .or("status.neq.approved,payment_status.is.null,payment_status.neq.due").limit(50));
  for (const place of stale) {
    try {
      const { token } = await hostToken(config, place.event.host_id);
      await cancelPaymentLink(token, place.payment_link_id).catch((error) => {
        // Already cancelled, expired or paid: nothing to retire (a payment arrives by webhook).
        if (!(error instanceof GatewayError) || error.status >= 500 || error.status === 0) throw error;
      });
      dbResult(await db.from("requests").update({ payment_link_cancelled_at: new Date().toISOString() }).eq("id", place.id).is("payment_link_cancelled_at", null));
      done.linksCancelled++;
    } catch (error) { reportError(error, "payments"); }
  }

  // 2. Refunds owed on online payments.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const owed = rows(await db.from("requests").select("id,event_id,user_id,gateway_payment_id,refund_amount_paise,payment_charge_paise,event:events(host_id,title,date,time,area,city)")
    .eq("payment_status", "refund_due").not("gateway_payment_id", "is", null)
    .or(`refund_requested_at.is.null,refund_requested_at.lt.${hourAgo}`).limit(25));
  for (const place of owed) {
    const claimed = dbResult(await db.from("requests").update({ refund_requested_at: new Date().toISOString() }).eq("id", place.id)
      .eq("payment_status", "refund_due").or(`refund_requested_at.is.null,refund_requested_at.lt.${hourAgo}`).select("id").maybeSingle());
    if (!claimed) continue;
    const amount = place.refund_amount_paise ?? place.payment_charge_paise;
    try {
      const { token } = await hostToken(config, place.event.host_id);
      // A refund sent before but not recorded (the save failed) is adopted, never sent twice.
      const earlier = (await listRefunds(token, place.gateway_payment_id)).find((r) => r.notes?.mehfil_request === place.id && r.status !== "failed");
      const refundId = earlier ? earlier.id : await refundPayment(token, place.gateway_payment_id, amount, { mehfil_request: place.id });
      dbResult(await db.from("requests").update({ gateway_refund_id: refundId, payment_status: "refund_pending", refund_error: null, updated_at: new Date().toISOString() }).eq("id", place.id));
      done.refundsSent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Refund failed";
      // The host disconnected Razorpay (or the refund was refused outright): the host must refund it themselves.
      const final = error instanceof ApiFailure || (error instanceof GatewayError && error.status >= 400 && error.status < 500);
      dbResult(await db.from("requests").update({ refund_error: message.slice(0, 300), ...(final ? { payment_status: "refund_failed" } : {}) }).eq("id", place.id));
      if (final) {
        done.refundsFailed++;
        const e = place.event;
        dbResult(await db.from("notifications").insert({
          user_id: e.host_id, event_id: place.event_id, kind: "host_refund_failed", in_app: true,
          data: { eventTitle: e.title, eventDate: e.date, eventTime: e.time, area: e.area, city: e.city, amount: Math.round(amount) / 100 },
        }));
      } else reportError(error, "payments");
    }
  }

  // 3. Tokens that expire within a week.
  const soon = rows(await db.from("host_gateway_accounts").select("*").eq("status", "connected").lt("expires_at", new Date(Date.now() + 7 * 86400_000).toISOString()).limit(25));
  for (const row of soon) {
    try { await refreshHost(config, row); done.tokensRefreshed++; } catch (error) { if (!(error instanceof ApiFailure)) reportError(error, "payments"); }
  }
  if (done.refundsFailed) sendQueuedSoon();
  return done;
}
