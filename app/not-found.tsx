import SiteChrome from "@/components/live/SiteChrome";

export const metadata = { title: "Page not found | Mehfil" };

export default function NotFound() {
  return <SiteChrome><div className="mf pg"><div className="disc-empty">
    <img className="empty-photo" src="/images/landing/carrom.webp" alt="" />
    <h1>Nobody&apos;s here</h1>
    <p>This page doesn&apos;t exist. The link may be old or missing a piece.</p>
    <a className="mf-btn" href="/">See what&apos;s on</a>
  </div></div></SiteChrome>;
}
