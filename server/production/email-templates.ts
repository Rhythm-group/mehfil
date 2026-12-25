import { CATEGORY_LABELS, type EmailCategory } from "@/lib/notification-copy";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

type Layout = {
  title: string;
  body: string;
  details?: string;
  cta: { label: string; url: string };
  /** Why the person is getting this email. */
  reason: string;
  settingsUrl: string;
  unsubscribe?: { url: string; category: EmailCategory };
};

/**
 * One layout for every email: a heading, a short message, an optional details line and one
 * button. Inline styles and tables, because many email apps ignore stylesheets.
 */
export function renderEmail(layout: Layout) {
  const { title, body, details, cta, reason, settingsUrl, unsubscribe } = layout;
  const unsubscribeHtml = unsubscribe
    ? ` · <a href="${escape(unsubscribe.url)}" style="color:#5f5f66;">Stop ${escape(CATEGORY_LABELS[unsubscribe.category])}</a>` : "";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;"><tr><td align="center" style="padding:24px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;">
<tr><td style="padding:28px 28px 8px;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#171717;">mehfil<span style="color:#7130c4;">&#10035;</span></td></tr>
<tr><td style="padding:8px 28px 0;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;">
<h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#171717;font-weight:700;">${escape(title)}</h1>
<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#3f3f46;">${escape(body)}</p>
${details ? `<p style="margin:0 0 20px;padding:12px 14px;background:#f4f4f5;border-radius:8px;font-size:15px;line-height:1.4;color:#171717;">${escape(details)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 28px;"><tr><td style="border-radius:8px;background:#7130c4;">
<a href="${escape(cta.url)}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${escape(cta.label)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #e4e4e7;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:13px;line-height:1.5;color:#5f5f66;">
${escape(reason)}<br><a href="${escape(settingsUrl)}" style="color:#5f5f66;">Email settings</a>${unsubscribeHtml}
</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [
    title, "", body, details ? `\n${details}` : "", "", `${cta.label}: ${cta.url}`, "", "—",
    reason, `Email settings: ${settingsUrl}`, unsubscribe ? `Stop ${CATEGORY_LABELS[unsubscribe.category]}: ${unsubscribe.url}` : "",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n").trim() + "\n";
  return { subject: title, html, text };
}
