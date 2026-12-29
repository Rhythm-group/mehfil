import { after } from "next/server";
import { REPORT_REASONS, type ReportAbout, type ReportCategory } from "@/lib/report-reasons";
import { dateLabel, withStop } from "@/lib/formatters";
import { adminDb, ApiFailure, dbResult } from "./config";
import { emailConfig, sendEmail } from "./email";
import { renderEmail } from "./email-templates";
import { publicName } from "./feed";
import { reportError } from "./report-error";

const MAX_DETAILS = 2000;

/** Checks what was sent. Pages opened before reasons existed send only words, which count as "Something else". */
export function readReport(body: any, about: ReportAbout): { label: string; details: string } {
  const category: ReportCategory = body?.category ?? "other";
  if (typeof category !== "string" || !Object.hasOwn(REPORT_REASONS[about], category)) throw new ApiFailure("Choose a reason", 400);
  const details = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (details.length > MAX_DETAILS) throw new ApiFailure("reason is too long", 400);
  if (category === "other" && !details) throw new ApiFailure("reason is required", 400);
  return { label: REPORT_REASONS[about][category], details };
}

/** What the review queue (public.reports.reason) keeps: the reason, their words, and the message if it is about one. */
export const reportText = ({ label, details }: { label: string; details: string }, message?: string) =>
  [label, details, message && `Reported message: "${message}"`].filter(Boolean).join("\n\n");

/** Where new reports are sent. The address lives in the environment, never in the code: the repository is public. */
export const reportsInbox = () => process.env.MEHFIL_REPORTS_EMAIL?.trim() || "";

export type Alert = { id: string; label: string; text: string; reporterId?: string; personId?: string; eventId?: string | null };

/** The email to the team. Only names already public on the site: never phone numbers or addresses. */
export function reportEmail(site: string, alert: Alert, names: { reporter?: string; person?: string; event?: { title: string; date: string } | null }) {
  const about = names.person || (names.event ? `"${names.event.title}"` : "");
  const gathering = names.event && names.person ? ` It's about the gathering "${names.event.title}" on ${dateLabel(names.event.date)}.` : "";
  const url = alert.personId ? `${site}/u/${encodeURIComponent(alert.personId)}` : alert.eventId ? `${site}/r/${encodeURIComponent(alert.eventId)}` : `${site}/`;
  return renderEmail({
    title: `New report: ${alert.label}`,
    body: about ? `${withStop(`${names.reporter || "Someone"} reported ${about}`)}${gathering}` : "Someone sent this through Report a concern. Their name and email are with it in the grievances table.",
    details: alert.text,
    cta: { label: alert.personId ? "See their profile" : alert.eventId ? "See the gathering" : "Open Mehfil", url },
    reason: `Reference ${alert.id}. It's saved in Supabase, in the ${about ? "reports" : "grievances"} table. Nobody outside the team has been told.`,
    logoUrl: site,
  });
}

export async function sendReportAlert(alert: Alert, db: any = adminDb()) {
  const to = reportsInbox();
  const config = emailConfig();
  if (!to || !config) { console.error(`[reports] saved, but nobody was emailed: ${to ? "email isn't set up" : "MEHFIL_REPORTS_EMAIL isn't set"}`); return false; }
  const ids = [alert.reporterId, alert.personId].filter(Boolean);
  const [people, event] = await Promise.all([
    ids.length ? db.from("users").select("id,name").in("id", ids) : { data: [], error: null },
    alert.eventId ? db.from("events").select("title,date").eq("id", alert.eventId).maybeSingle() : { data: null, error: null },
  ]);
  const name = (id?: string) => { const row = (people.data || []).find((p: any) => p.id === id); return row ? publicName(row.name) : id ? "Someone" : undefined; };
  const message = reportEmail(config.site, alert, { reporter: name(alert.reporterId), person: name(alert.personId), event: event.data });
  for (let attempt = 1; ; attempt++) {
    const result = await sendEmail({ to, ...message, idempotencyKey: `report-${alert.id}` });
    if (result.ok) return true;
    if (!result.retry || attempt === 3) throw new Error(`Report alert not sent: ${result.error}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
}

/** Emails the team once the person has had their answer. The report is already saved, so a failed email never loses it. */
export function alertTeamSoon(alert: Alert) {
  const failed = (error: unknown) => { console.error("[reports] alert failed", error); reportError(error, "reports"); };
  try { after(() => sendReportAlert(alert).catch(failed)); } catch (error) { failed(error); }
}

/** The message someone is reporting, if it is that person's and the reporter was in the room to see it. */
export async function reportedMessage(db: any, messageId: string, reporterId: string, personId: string): Promise<{ eventId: string; text: string }> {
  const missing = new ApiFailure("Message not found", 404);
  if (!/^[\w-]{1,100}$/.test(messageId)) throw missing;
  const message = dbResult(await db.from("messages").select("event_id,user_id,text").eq("id", messageId).maybeSingle()) as any;
  if (!message || message.user_id !== personId) throw missing;
  const event = dbResult(await db.from("events").select("host_id").eq("id", message.event_id).maybeSingle()) as any;
  if (event?.host_id !== reporterId) {
    const place = dbResult(await db.from("requests").select("id").eq("event_id", message.event_id).eq("user_id", reporterId).eq("status", "approved").maybeSingle());
    if (!place) throw missing;
  }
  return { eventId: message.event_id, text: message.text };
}
