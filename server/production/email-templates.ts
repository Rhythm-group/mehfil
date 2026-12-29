import { CATEGORY_LABELS, type EmailCategory } from "@/lib/notification-copy";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

type Layout = {
  title: string;
  body: string;
  details?: string;
  cta: { label: string; url: string };
  /** Why the person is getting this email. */
  reason: string;
  /** Left out of emails to our own team, which have no settings; `logoUrl` then says where the logo is. */
  settingsUrl?: string;
  logoUrl?: string;
  unsubscribe?: { url: string; category: EmailCategory };
};

/**
 * One layout for every email: a heading, a short message, an optional details line and one
 * button. Inline styles and tables, because many email apps ignore stylesheets.
 */
export function renderEmail(layout: Layout) {
  const { title, body, details, cta, reason, settingsUrl, logoUrl, unsubscribe } = layout;
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;";
  // A PNG, because many email apps don't show SVGs. Until pictures load, the alt text shows in the same style.
  const logo = new URL("/icons/logo-email.png", settingsUrl || logoUrl).href;
  const unsubscribeHtml = unsubscribe
    ? `<br><a href="${escape(unsubscribe.url)}" style="color:#625c55;">Stop ${escape(CATEGORY_LABELS[unsubscribe.category])}</a>` : "";
  // The hidden line is what inboxes show next to the subject. Text on the orange button is dark: white is too faint on it.
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f1ee;">
<div style="display:none;max-height:0;overflow:hidden;">${escape(body)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1ee;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border-radius:20px;">
<tr><td style="padding:28px 28px 0;${font}font-size:26px;line-height:1;font-weight:900;letter-spacing:-1px;color:#141210;"><img src="${escape(logo)}" width="111" height="30" alt="mehfil" style="display:block;border:0;"></td></tr>
<tr><td style="padding:28px 28px 32px;${font}color:#141210;">
<h1 style="margin:0 0 14px;font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-.5px;word-break:break-word;">${escape(title)}</h1>
<p style="margin:0 0 20px;font-size:17px;line-height:1.5;word-break:break-word;">${escape(body)}</p>
${details ? `<p style="margin:0 0 24px;padding:16px 18px;background:#f3f1ee;border-radius:14px;font-size:17px;line-height:1.4;font-weight:700;word-break:break-word;white-space:pre-line;">${escape(details)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:14px;background:#ff5c22;">
<a href="${escape(cta.url)}" style="display:inline-block;padding:15px 26px;font-size:17px;line-height:1.3;font-weight:700;color:#141210;text-decoration:none;border-radius:14px;">${escape(cta.label)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:20px 28px 26px;border-top:1px solid #e4dfd9;${font}font-size:14px;line-height:1.6;color:#625c55;">
${escape(reason)}${settingsUrl ? `<br><a href="${escape(settingsUrl)}" style="color:#625c55;">Email settings</a>` : ""}${unsubscribeHtml}
</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [
    title, "", body, details ? `\n${details}` : "", "", `${cta.label}: ${cta.url}`, "", "—",
    reason, settingsUrl ? `Email settings: ${settingsUrl}` : "", unsubscribe ? `Stop ${CATEGORY_LABELS[unsubscribe.category]}: ${unsubscribe.url}` : "",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n").trim() + "\n";
  return { subject: title, html, text };
}
