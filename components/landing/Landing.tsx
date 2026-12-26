"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Drawing, Icon, SeatDots, type ArtName } from "@/components/live/Art";
import { SiteFooter, Wordmark } from "@/components/live/SiteChrome";
import { liveAuth } from "@/lib/api/live";

type Sample = {
  key: ArtName; label: string; photo: string; title: string; when: string; area: string; price: string;
  host: string; taken: number; total: number; ask: string; answer: string;
};

// Examples only, and labelled as such on the page. Real gatherings are listed under "See what's on".
const SAMPLES: Sample[] = [
  { key: "chai", label: "Chai", photo: "social", title: "Cutting chai and a long chat", when: "Sat, 5:00 pm", area: "Indiranagar", price: "Free", host: "Farah", taken: 4, total: 8, ask: "Is it okay if I come alone?", answer: "Most of us did. First cup's on me." },
  { key: "cricket", label: "Cricket", photo: "sports", title: "Gully cricket, all levels", when: "Sun, 7:00 am", area: "Kothrud", price: "Free", host: "Rohan", taken: 9, total: 12, ask: "I haven't batted since school.", answer: "Perfect. One-tip-one-hand rules." },
  { key: "carrom", label: "Carrom", photo: "games", title: "Carrom on the terrace", when: "Sat, 6:30 pm", area: "Salt Lake", price: "Free", host: "Ishita", taken: 5, total: 6, ask: "Do you have a striker?", answer: "Two. Bring your luck." },
  { key: "tabla", label: "Music", photo: "music", title: "Tabla and whatever you play", when: "Fri, 7:00 pm", area: "Mylapore", price: "₹150", host: "Arjun", taken: 7, total: 10, ask: "Can I just listen?", answer: "Listening counts. Come." },
  { key: "sketch", label: "Sketching", photo: "demo/lodhi", title: "Lodhi Garden picnic and sketching", when: "Sun, 4:30 pm", area: "Lodhi Colony", price: "Free", host: "Meera", taken: 6, total: 8, ask: "I can't draw at all.", answer: "Neither can half of us." },
  { key: "book", label: "Books", photo: "books", title: "Bring the book you never finished", when: "Sun, 11:00 am", area: "Bandra", price: "Free", host: "Neil", taken: 3, total: 7, ask: "Which book are we reading?", answer: "Yours. Tell us why you stopped." },
];

/** Signed-in people go straight to the gatherings; the landing page is for everyone else. */
function useSkipWhenSignedIn() {
  const router = useRouter();
  useEffect(() => {
    // Older links point at "/#view=…": hand them to the app with the screen they ask for.
    if (window.location.hash.startsWith("#view=")) { window.location.replace(`/events${window.location.hash}`); return; }
    let active = true;
    try {
      liveAuth().auth.getSession().then(({ data }) => { if (active && data.session) router.replace("/events"); }).catch(() => undefined);
    } catch { /* Not configured: just show the page. */ }
    return () => { active = false; };
  }, [router]);
}

function Hero() {
  const [pick, setPick] = useState<ArtName>("sketch");
  const [joined, setJoined] = useState(false);
  const sample = SAMPLES.find((s) => s.key === pick)!;
  const taken = sample.taken + (joined ? 1 : 0);
  const left = sample.total - taken;

  return <section className="land-hero" aria-labelledby="land-title">
    <div className="land-say">
      <h1 id="land-title">Chai, carrom and gully cricket with people nearby</h1>
      <p>Neighbours host small gatherings in Indian cities. Pick one, say you&apos;re coming and turn up.</p>
      <div className="land-actions">
        <a className="land-btn" href="/signin/">Join Mehfil</a>
        <a className="land-btn land-btn--soft" href="/events/">See what&apos;s on</a>
      </div>
    </div>

    <div className="land-preview">
      <div className="land-picks" role="group" aria-label="Choose an example gathering">
        {SAMPLES.map((s) => <button key={s.key} type="button" aria-pressed={pick === s.key} onClick={() => { setPick(s.key); setJoined(false); }}>
          <Drawing name={s.key} size={32} /><span>{s.label}</span>
        </button>)}
      </div>
      <article className="land-card" aria-label="Example gathering">
        <div className="land-photo" style={{ backgroundImage: `url(/images/${sample.photo}.webp)` }}>
          <span className="land-flag">Example</span>
        </div>
        <div className="land-card-body" key={sample.key}>
          <h2>{sample.title}</h2>
          <p className="land-meta">{sample.when} · {sample.area} · {sample.price}</p>
          <div className="land-chat" aria-hidden="true">
            <p>{sample.ask}</p>
            <p data-host><b>{sample.host}, host</b>{sample.answer}</p>
          </div>
          <div className="land-foot">
            <div className="land-seats"><SeatDots taken={taken} total={sample.total} /><span>{left ? `${left} ${left === 1 ? "place" : "places"} left` : "Full"}</span></div>
            <button type="button" className="land-join" data-on={joined || undefined} aria-pressed={joined} onClick={() => setJoined((v) => !v)}>
              {joined ? <><Icon name="check" size={16} />You&apos;re in</> : "Count me in"}
            </button>
          </div>
          <p className="land-note" role="status">{joined ? <>A practice run. <a href="/signin/">Join Mehfil</a> to do it for real</> : `${taken} of ${sample.total} going`}</p>
        </div>
      </article>
    </div>
  </section>;
}

/** A hand-drawn neighbourhood: streets, a park, a lake and one fuzzy circle for "around here". */
function MapArt() {
  return <svg className="land-map" viewBox="0 0 420 340" role="img" aria-label="Drawing of a neighbourhood map with an area circled">
    <rect width="420" height="340" rx="28" fill="#e6ede5" />
    <path d="M26 214c26-22 70-18 92 6s10 62-28 70-70-12-76-34 0-32 12-42Z" fill="#c9dcc4" />
    <path d="M300 24c38-12 90 6 98 40s-18 58-52 52-18-34-44-44-28-40-2-48Z" fill="#c6dde6" />
    <g fill="none" stroke="#fff" strokeLinecap="round">
      <path d="M-10 160C90 150 150 96 250 104s120 52 190 40" strokeWidth="18" />
      <path d="M140-10c-6 90 30 120 22 200s-30 90-22 160" strokeWidth="14" />
      <path d="M-10 70c80 8 140-26 170-80M250 104c-6 70 40 120 30 250M162 196c70 6 130 44 270 36M300 250c30-40 70-60 140-62" strokeWidth="9" />
    </g>
    <g fill="#d5ddd2">
      {[[40, 30], [74, 26], [44, 96], [78, 100], [186, 40], [220, 44], [196, 138], [232, 146], [196, 250], [232, 262], [316, 160], [352, 170], [330, 286], [366, 280]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="26" height="20" rx="6" />)}
    </g>
    <g fill="#8fb487">{[[52, 236], [80, 258], [64, 212], [98, 238]].map(([x, y]) => <g key={`${x}-${y}`}><circle cx={x} cy={y} r="11" /><rect x={x - 1.5} y={y + 8} width="3" height="9" /></g>)}</g>
    <circle cx="222" cy="188" r="66" fill="#f2793a" opacity=".2" />
    <circle cx="222" cy="188" r="66" fill="none" stroke="#f2793a" strokeWidth="2.5" strokeDasharray="6 8" strokeLinecap="round" />
    <path d="M222 214s-26-22-26-42a26 26 0 0 1 52 0c0 20-26 42-26 42Z" fill="#171514" />
    <circle cx="222" cy="172" r="10" fill="#f4b740" />
  </svg>;
}

export default function Landing() {
  useSkipWhenSignedIn();
  return <div className="live-shell land" data-theme="light">
    <header className="land-header">
      <a href="/" aria-label="Mehfil home"><Wordmark /></a>
      <nav aria-label="Main navigation">
        <a className="land-wide" href="/events/">See what&apos;s on</a>
        <a href="/host/">Host</a>
        <a href="/signin/">Sign in</a>
      </nav>
    </header>

    <main>
      <Hero />

      <section className="land-section" aria-labelledby="land-how">
        <h2 id="land-how">How joining works</h2>
        <ol className="land-steps">
          <li>
            <div className="land-demo" aria-hidden="true">
              {[["games", "Carrom on the terrace", "Sat, 6:30 pm · Salt Lake", 5, 6], ["social", "Cutting chai and a long chat", "Sat, 5:00 pm · Indiranagar", 4, 8], ["sports", "Gully cricket, all levels", "Sun, 7:00 am · Kothrud", 9, 12]].map(([photo, title, where, taken, total]) =>
                <div className="land-row" key={photo}><img src={`/images/${photo}-small.webp`} alt="" loading="lazy" /><span><b>{title}</b><small>{where}</small></span><em>{Number(total) - Number(taken)} left</em></div>)}
            </div>
            <h3>Find one close by</h3>
            <p>Filter by city, day and the sort of thing you like</p>
          </li>
          <li>
            <div className="land-demo land-demo--chat" aria-hidden="true">
              <p>Hi all, first time here</p>
              <p data-them>Welcome. Look for the blue mat near gate 1</p>
              <p>Bringing samosas</p>
              <p data-them>Best newcomer already</p>
            </div>
            <h3>Say hi first</h3>
            <p>A group chat with the host and guests opens once you have a place</p>
          </li>
          <li>
            <div className="land-demo land-demo--ticket" aria-hidden="true">
              <b>Lodhi Garden picnic</b><small>Sun, 4:30 pm</small>
              <hr />
              <svg viewBox="0 0 21 21" width="80" height="80" shapeRendering="crispEdges">
                <path fill="#1f1b16" d="M0 0h7v7H0ZM14 0h7v7h-7ZM0 14h7v7H0Z" /><path fill="#fff" d="M1 1h5v5H1ZM15 1h5v5h-5ZM1 15h5v5H1Z" /><path fill="#1f1b16" d="M2 2h3v3H2ZM16 2h3v3h-3ZM2 16h3v3H2ZM8 0h2v2H8ZM11 1h2v3h-2ZM8 4h1v3H8ZM9 8h3v2H9ZM0 8h2v1H0ZM3 9h3v2H3ZM13 8h2v3h-2ZM17 9h4v2h-4ZM7 11h2v3H7ZM11 12h3v2h-3ZM16 13h2v3h-2ZM8 16h3v2H8ZM12 17h2v4h-2ZM15 18h3v2h-3ZM19 16h2v5h-2ZM9 19h2v2H9Z" />
              </svg>
              <code>7K2Q</code>
            </div>
            <h3>Show your ticket</h3>
            <p>Your host scans it at the door, even without signal</p>
          </li>
        </ol>
      </section>

      <section className="land-section land-safe" aria-labelledby="land-safety">
        <div>
          <h2 id="land-safety">Turning up alone is normal</h2>
          <ul>
            <li><Icon name="shield" size={18} /><span><b>Hosts show ID first</b>Every host verifies who they are with DigiLocker before posting</span></li>
            <li><Icon name="lock" size={18} /><span><b>The address stays private</b>Only approved guests see it, on the day of the gathering</span></li>
            <li><Icon name="people" size={18} /><span><b>Groups stay small</b>Never more than 20 people, often far fewer</span></li>
            <li><Icon name="chat" size={18} /><span><b>You can report anything</b>Reports go privately to our team, and you can block anyone</span></li>
          </ul>
        </div>
        <MapArt />
      </section>

      <section className="land-host" aria-labelledby="land-hosting">
        <div>
          <h2 id="land-hosting">Got a terrace, a carrom board or a free Sunday?</h2>
          <p>That&apos;s enough to host. You pick the day, the group size and who gets in. Keep it free, or set a price guests pay you by UPI.</p>
          <a className="land-btn" href="/host/">Host a gathering</a>
        </div>
        <Drawing name="carrom" size={200} />
      </section>
    </main>
    <SiteFooter />
  </div>;
}
