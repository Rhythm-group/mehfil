import Wordmark from "./Wordmark";

type Links = ReadonlyArray<readonly [href: string, label: string]>;

const EXPLORE: Links = [["#gatherings", "What's on"], ["/host/", "Host a gathering"], ["#land-questions", "Common questions"]];
const SAFETY: Links = [["/legal/guidelines/", "Community guidelines"], ["/legal/host-rules/", "Host rules"], ["/grievance/", "Report a concern"]];
const SMALL_PRINT: Links = [["/legal/terms/", "Terms"], ["/legal/privacy/", "Privacy"], ["/legal/cookies/", "Cookies"], ["/credits/", "Photo credits"]];

function Group({ title, links }: { title: string; links: Links }) {
  return <nav aria-label={title}>
    <p>{title}</p>
    <ul>{links.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
  </nav>;
}

/**
 * The end of every page. On the landing page (`big`) it is black, with the name standing on the
 * bottom edge. Inside the app it is quiet, and leaves out what the navigation already has.
 */
export default function SiteFooter({ big = false }: { big?: boolean }) {
  return <footer className="mf sf mf-wrap" data-big={big || undefined}>
    <div className="sf-top">
      <div className="sf-say">
        {big ? <h2>See you there?</h2> : <a className="sf-home" href="/" aria-label="Mehfil home"><Wordmark /></a>}
        <p>Small gatherings, hosted by people in your city.</p>
      </div>
      {big && <Group title="Explore" links={EXPLORE} />}
      <Group title="Staying safe" links={SAFETY} />
      <Group title="Small print" links={SMALL_PRINT} />
      <p className="sf-note">In immediate danger? Call <a href="tel:112">112</a>, India&apos;s emergency number.</p>
    </div>
    {big && <div className="sf-name" data-arrive aria-hidden="true"><Wordmark /></div>}
  </footer>;
}
