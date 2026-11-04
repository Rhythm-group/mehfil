import React from "react";
import { punePhotos } from "@/lib/reference-photos";

export interface FooterProps {
  onGo: (view: string) => void;
  onReset: () => void;
}

export default function Footer({ onGo, onReset }: FooterProps) {
  return (
    <footer className="site-footer" aria-label="Site footer">
      {/* 1. Symmetrical Top Coordinate Bar */}
      <div className="footer-top-coords">
        <button
          className="wordmark footer-wordmark"
          onClick={() => onGo("discover")}
          aria-label="Return to Mehfil discover feed"
        >
          mehfil<span className="flower-glyph">✳</span>
        </button>

        <div className="footer-hubs">
          <span>Pune</span>
          <span className="hub-dot">·</span>
          <span>Mumbai</span>
          <span className="hub-dot">·</span>
          <span>Bengaluru</span>
          <span className="hub-dot">·</span>
          <span>Delhi NCR</span>
          <span className="hub-dot">·</span>
          <span>Hyderabad</span>
          <span className="hub-dot">·</span>
          <span>Kolkata</span>
          <span className="hub-dot">·</span>
          <span>Chennai</span>
        </div>
      </div>

      {/* 2. Monumental Architectural Statement */}
      <div className="footer-monument-wrap">
        <h2 className="footer-monument-title">
          Once in a Lifetime,<br />Every Weekend.
        </h2>
        <p className="footer-monument-tagline">
          INTIMATE GATHERINGS · ALCOHOL-FREE · HIGH TRUST
        </p>
      </div>

      {/* 3. Museum-Grade 3-Column Information Grid */}
      <div className="footer-columns-grid">
        {/* Column 1: Philosophy */}
        <div className="footer-col">
          <h3 className="footer-col-title">The Philosophy</h3>
          <p className="footer-text">
            Mehfil is dedicated to small, intentional gatherings of 4 to 12
            people. Hosted in living rooms, terrace rooftops, community studios,
            and quiet parks.
          </p>
          <p className="footer-text">
            No alcohol, no commercial sales pitches, and no digital distractions.
            Just real conversations, chai, and good company.
          </p>
        </div>

        {/* Column 2: Safety & Transparency */}
        <div className="footer-col">
          <h3 className="footer-col-title">Safety &amp; Privacy</h3>
          <p className="footer-text">
            Addresses are never public. Venue coordinates unlock exclusively for
            approved attendees on the morning of the gathering.
          </p>
          <div className="footer-links-list">
            <details className="photo-credits-modal">
              <summary className="credits-trigger">Photo credits</summary>
              <div className="credits-body">
                <p>
                  Candid reference images from India, licensed under Creative
                  Commons &amp; Pexels:
                </p>
                <ul>
                  <li>
                    <a
                      href="https://commons.wikimedia.org/wiki/File:Carrom_by_night%2C_Mumbai.jpg"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Carrom, Mumbai: Madhav Pai (CC BY 2.0)
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://www.pexels.com/photo/tea-on-clay-cups-11413997/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Chai, Agra: Amit Sharma (Pexels)
                    </a>
                    {' '}·{' '}
                    <a
                      href="https://www.pexels.com/license/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Pexels licence
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://commons.wikimedia.org/wiki/File:Lalbagh_botanical_garden_20200112_081618.jpg"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Garden, Bengaluru: Amol.Gaitonde (CC BY-SA 4.0)
                    </a>
                  </li>
                  {Object.values(punePhotos).map((photo) => (
                    <li key={photo.file}>
                      <a
                        href={photo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {photo.file.replace("pune-", "")}: {photo.author} (
                        {photo.license})
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
            <a
              href="https://www.geonames.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-subtle-link"
            >
              City spatial data: GeoNames
            </a>
          </div>
        </div>

        {/* Column 3: Prototype & Local Actions */}
        <div className="footer-col">
          <h3 className="footer-col-title">Demo &amp; Testing</h3>
          <p className="footer-text">
            All data stays completely in your browser&apos;s local storage. No
            cookies, tracking pixels, or third-party servers.
          </p>
          <div className="footer-actions">
            <button
              className="retro-action-btn"
              onClick={onReset}
              title="Reset all demo passes, requests and drafts"
            >
              Reset activity ↺
            </button>
            <small className="footer-subnote">
              Fictional phone auth &amp; QR verification prototype
            </small>
          </div>
        </div>
      </div>

      {/* 4. Panoramic Horizon Crowd Silhouette along the bottom baseline */}
      <div className="footer-horizon-container" aria-hidden="true">
        <svg
          className="footer-horizon-svg"
          viewBox="0 0 1440 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="none"
        >
          {/* Ground baseline */}
          <line
            x1="0"
            y1="119"
            x2="1440"
            y2="119"
            stroke="#1A1A1A"
            strokeWidth="1.5"
          />

          {/* Group 1 (Left): Two friends sitting on bench with chai */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            {/* Bench */}
            <rect x="80" y="98" width="80" height="4" rx="2" />
            <rect x="92" y="102" width="4" height="17" />
            <rect x="144" y="102" width="4" height="17" />
            {/* Person 1 (Sitting left) */}
            <circle cx="106" cy="74" r="8" />
            <path d="M96 102 C96 86 116 86 116 102 Z" />
            {/* Person 2 (Sitting right with cup) */}
            <circle cx="134" cy="73" r="8" />
            <path d="M124 102 C124 85 144 85 144 102 Z" />
            {/* Chai cup steam */}
            <path d="M120 89 C118 86 122 84 120 81" stroke="#1A1A1A" strokeWidth="1.2" fill="none" />
          </g>

          {/* Group 2: Strolling pair with acoustic guitar bag */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            <circle cx="280" cy="62" r="8.5" />
            <path d="M269 119 L276 88 C276 76 292 76 292 88 L299 119 Z" />
            {/* Companion */}
            <circle cx="312" cy="65" r="8" />
            <path d="M302 119 L308 90 C308 79 322 79 322 90 L328 119 Z" />
            {/* Guitar bag shape on back */}
            <path d="M264 92 C262 78 270 70 273 84 Z" />
          </g>

          {/* Group 3 (Center-Left): Casual chess players huddled over small low stool */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            {/* Low table / stool */}
            <rect x="490" y="104" width="44" height="4" rx="1.5" />
            <rect x="500" y="108" width="3" height="11" />
            <rect x="521" y="108" width="3" height="11" />
            {/* Player left leaning forward */}
            <circle cx="478" cy="80" r="8" />
            <path d="M466 119 C466 94 490 94 490 119 Z" />
            {/* Player right chin in hand */}
            <circle cx="546" cy="79" r="8" />
            <path d="M534 119 C534 93 558 93 558 119 Z" />
            {/* Little chess pieces on table */}
            <rect x="505" y="99" width="3" height="5" />
            <rect x="515" y="100" width="3" height="4" />
          </g>

          {/* Group 4 (Center): Mehfil circle - friends in animated conversation */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            <circle cx="700" cy="64" r="8" />
            <path d="M690 119 L696 89 C696 78 710 78 710 89 L716 119 Z" />
            {/* Person gesturing */}
            <circle cx="732" cy="62" r="8.5" />
            <path d="M720 119 L728 87 C728 75 744 75 744 87 L750 119 Z" />
            <circle cx="762" cy="66" r="8" />
            <path d="M752 119 L758 91 C758 80 772 80 772 91 L778 119 Z" />
          </g>

          {/* Group 5 (Center-Right): Someone reading a book with a dog resting beside */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            {/* Reader sitting cross-legged */}
            <circle cx="940" cy="82" r="8" />
            <path d="M926 119 C926 98 954 98 954 119 Z" />
            {/* Resting friendly dog */}
            <ellipse cx="975" cy="112" rx="14" ry="7" />
            <circle cx="990" cy="107" r="5" />
            <path d="M994 104 L998 108" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" />
          </g>

          {/* Group 6: Two people greeting each other warmly with folded hands / namaste */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            <circle cx="1140" cy="63" r="8.5" />
            <path d="M1130 119 L1136 88 C1136 76 1150 76 1150 88 L1156 119 Z" />
            {/* Hand gesture */}
            <path d="M1150 84 L1158 80" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" />
            <circle cx="1178" cy="64" r="8" />
            <path d="M1168 119 L1174 89 C1174 77 1188 77 1188 89 L1194 119 Z" />
          </g>

          {/* Group 7 (Far Right): Someone looking through camera capturing the gathering */}
          <g className="crowd-silhouette" fill="#1A1A1A">
            <circle cx="1340" cy="65" r="8" />
            <path d="M1330 119 L1336 90 C1336 78 1350 78 1350 90 L1356 119 Z" />
            <rect x="1344" y="69" width="10" height="7" rx="1.5" />
          </g>
        </svg>
      </div>

      {/* Baseline Copyright & Tag */}
      <div className="footer-bottom-baseline">
        <span>© {new Date().getFullYear()} Mehfil · Built for authentic neighbourhood gatherings</span>
        <span>Pure White Editorial Edition</span>
      </div>
    </footer>
  );
}
