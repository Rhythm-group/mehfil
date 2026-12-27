import SiteChrome from "@/components/live/SiteChrome";
import { CATEGORY_LABELS, type EmailCategory } from "@/lib/notification-copy";
import { readUnsubscribeToken } from "@/server/production/email";

export const metadata = { title: "Email settings | Mehfil", robots: { index: false } };

/**
 * The "Stop these emails" link lands here. Stopping takes a button press (a POST), so link
 * scanners that open every link in an inbox can't unsubscribe anyone.
 */
export default async function UnsubscribePage({ searchParams }: PageProps<"/email/unsubscribe">) {
  const params = await searchParams;
  const done = typeof params.done === "string" && params.done in CATEGORY_LABELS ? params.done as EmailCategory : null;
  const token = typeof params.token === "string" ? params.token : "";
  const valid = token ? readUnsubscribeToken(token) : null;

  return <SiteChrome><section className="live-panel live-unsubscribe">
    {done ? <>
      <h1>You&apos;re unsubscribed</h1>
      <p>You won&apos;t get {CATEGORY_LABELS[done]} any more. You can switch them back on any time in your profile.</p>
      <a className="secondary" href="/signin/#notifications">Email settings</a>
    </> : valid ? <>
      <h1>Stop these emails?</h1>
      <p>You&apos;ll no longer get {CATEGORY_LABELS[valid.category]}. Other emails, and everything in the app, stay as they are.</p>
      <form method="post" action={`/api/v1/email/unsubscribe/?token=${encodeURIComponent(token)}`}>
        <input type="hidden" name="from" value="page" />
        <button className="primary">Unsubscribe</button>
      </form>
      <p className="live-hint">Changed your mind? Just close this page.</p>
    </> : <>
      <h1>This link doesn&apos;t work</h1>
      <p>It may be incomplete. You can change which emails you get in your profile.</p>
      <a className="secondary" href="/signin/#notifications">Email settings</a>
    </>}
  </section></SiteChrome>;
}
