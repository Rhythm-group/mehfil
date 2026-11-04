import { punePhotos } from "@/lib/reference-photos";

export interface FooterProps {
  onGo: (view: string) => void;
  onReset: () => void;
}

export default function Footer({ onGo, onReset }: FooterProps) {
  return (
    <footer>
      <button className="wordmark" onClick={() => onGo("discover")}>
        mehfil<span>✳</span>
      </button>
      <a href="https://www.geonames.org/">City data: GeoNames</a>
      <details className="photo-credits">
        <summary>Photo credits</summary>
        <p>
          Reference images from India, not the actual venues or guests.
          Cropped and resized.
        </p>
        <a href="https://commons.wikimedia.org/wiki/File:Carrom_by_night%2C_Mumbai.jpg">
          Carrom, Mumbai: Madhav Pai
        </a>
        {" · "}
        <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>
        <br />
        <a href="https://www.pexels.com/photo/tea-on-clay-cups-11413997/">
          Chai, Agra: Amit Sharma
        </a>
        {" · "}
        <a href="https://www.pexels.com/license/">Pexels licence</a>
        <br />
        <a href="https://commons.wikimedia.org/wiki/File:Lalbagh_botanical_garden_20200112_081618.jpg">
          Garden, Bengaluru: Amol.Gaitonde
        </a>
        {" · "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">
          CC BY-SA 4.0
        </a>
        {Object.values(punePhotos).map((photo) => (
          <p key={photo.file}>
            <a href={photo.url}>
              {photo.file.replace("pune-", "")}: {photo.author}
            </a>
            {" · "}
            <a href={photo.licenseUrl}>{photo.license}</a> · Cropped/resized
          </p>
        ))}
      </details>
      <p>
        <br />
        <small>Small gatherings across India.</small>
      </p>
      <button className="text-button" onClick={onReset}>
        Reset activity ↺
      </button>
    </footer>
  );
}
