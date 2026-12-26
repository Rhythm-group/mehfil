import SiteChrome from "@/components/live/SiteChrome";
import credits from "@/lib/photo-credits.json";

export const metadata = { title: "Photo credits | Mehfil" };

export default function CreditsPage() {
  return <SiteChrome><div className="live-legal">
    <h1>Photo credits</h1>
    <p>Photos come from Wikimedia Commons, Unsplash and rawpixel. We cropped and resized them, and our versions stay under the licence shown. They illustrate a type of gathering and do not show actual Mehfil events.</p>
    <ul>{credits.map(({ slug, photographer, url, license = "Unsplash License", licenseUrl = "https://unsplash.com/license" }) => <li key={slug}><a href={url}>{slug[0].toUpperCase() + slug.slice(1)}</a> by {photographer}, <a href={licenseUrl}>{license}</a></li>)}</ul>
    <h2>Neighbourhoods</h2>
    <p>Neighbourhood names and centre points come from <a href="https://www.wikidata.org/">Wikidata</a> and from <a href="https://www.geonames.org/">GeoNames</a>, which is available under the <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0 licence</a>.</p>
  </div></SiteChrome>;
}
