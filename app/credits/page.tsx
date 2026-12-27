import SiteChrome from "@/components/live/SiteChrome";
import credits from "@/lib/photo-credits.json";

export const metadata = { title: "Photo credits | Mehfil" };

export default function CreditsPage() {
  return <SiteChrome><div className="mf pg">
    <header className="pg-head">
      <h1>Photo credits</h1>
      <p>We cropped and resized these photos, and our versions stay under the licence shown. They show the kind of thing people do together, not actual Mehfil gatherings.</p>
    </header>
    <ul className="pg-photos">{credits.map(({ title, image, photographer, url, license = "Unsplash License", licenseUrl = "https://unsplash.com/license" }) => <li key={url}>
      <img src={`/images/${image}.webp`} alt="" width={600} height={400} loading="lazy" decoding="async" />
      <a className="pg-photo-title" href={url}>{title}</a>
      <p>{photographer}</p>
      <a className="pg-licence" href={licenseUrl} aria-label={`${license}, the licence for ${title}`}>{license}</a>
    </li>)}</ul>
    <section className="pg-contact"><h2>Neighbourhoods</h2>
      <p>Neighbourhood names and centre points come from <a href="https://www.wikidata.org/">Wikidata</a> and from <a href="https://www.geonames.org/">GeoNames</a>, which is available under the <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0 licence</a>.</p>
    </section>
  </div></SiteChrome>;
}
