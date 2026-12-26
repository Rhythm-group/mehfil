import Cover from "@/components/ui/Cover";
import GatheringCard from "@/components/ui/GatheringCard";
import Wordmark from "@/components/ui/Wordmark";
import { archivo } from "@/components/ui/fonts";
import { footerLinks } from "@/components/live/footer-links";
import type { Example } from "@/lib/landing-examples";
import type { Event } from "@/types/domain";
import Hero from "./Hero";
import SkipWhenSignedIn from "./SkipWhenSignedIn";

const WEEK = [
  { day: "Wed", title: "You find carrom nearby", text: "See the host, the price, and how many places are left before you ask." },
  { day: "Thu", title: "The host says yes", text: "If there's a price, you pay the host. The guest chat opens.", message: "First time here. Okay to come alone?" },
  { day: "Sat", title: "You sort out the details", text: "Ask what to bring, or who else is coming from your side of town.", message: "Bring a striker if you have one" },
  { day: "Sun", title: "You turn up", text: "The address unlocks on the day. Show your pass at the door and you're in." },
];

const RULES = [
  ["Hosts prove who they are", "ID is checked through DigiLocker before anyone can host."],
  ["20 people at most", "Small enough that the host knows your name."],
  ["Addresses stay private", "Only confirmed guests see the exact place, on the day."],
  ["Report or block anyone", "Reports go to our team, not to the person you're reporting."],
];

const QUESTIONS = [
  ["Can I come alone?", "Yes. Gatherings are small, and the guest chat opens once you have a place, so you can say hello first."],
  ["Where does my money go?", "To the host. Mehfil doesn't hold it. Gatherings are free unless the host shows a price."],
  ["What if I can't make it?", "Give up your place in the app so someone else can take it. If you paid and it's more than 24 hours before the start, the host must refund you in full."],
  ["Who can host?", "Anyone who has completed their profile and verified their ID with DigiLocker. You choose the day, the group size and who gets in."],
];

/** Fewer real gatherings than this looks empty, so the page shows labelled examples instead. */
const ENOUGH = 3;

export default function Landing({ gatherings, examples }: { gatherings: Event[]; examples: Example[] }) {
  const real = gatherings.length >= ENOUGH;
  return <div className={`mf land ${archivo.variable}`} data-theme="light">
    <SkipWhenSignedIn />
    <header className="land-header mf-wrap">
      <a className="land-home" href="/"><Wordmark /></a>
      <nav aria-label="Main navigation"><a href="/events/">Discover</a><a href="/host/">Host</a></nav>
      <a className="mf-btn mf-btn--small mf-btn--quiet" href="/signin/">Join or sign in</a>
    </header>

    <main>
      <Hero examples={examples.filter((e) => e.headline)} />

      <section className="land-section mf-wrap" aria-labelledby="land-soon">
        <div className="land-head">
          <div><h2 id="land-soon">{real ? "Coming up" : "What people host"}</h2>{!real && <p>These are examples. Real gatherings are in Discover.</p>}</div>
          <a className="mf-btn mf-btn--quiet" href="/events/">See what&apos;s on</a>
        </div>
        <div className="mf-grid land-cards">
          {real ? gatherings.slice(0, gatherings.length < 6 ? 3 : 6).map((e) => <GatheringCard key={e.id} event={e} href={`/r/${encodeURIComponent(e.id)}/`} />)
            : [...examples].reverse().slice(0, 6).map((e) => <GatheringCard key={e.id} event={e} />)}
        </div>
      </section>

      <section className="land-section land-sunk mf-wrap" aria-labelledby="land-week">
        <h2 id="land-week">Spot it Wednesday, be there Sunday</h2>
        <ol className="land-week">{WEEK.map(({ day, title, text, message }) => <li key={day}>
          <div className="land-day">{day}</div>
          <div><h3>{title}</h3><p>{text}</p>{message && <p className="land-message">{message}</p>}</div>
        </li>)}</ol>
      </section>

      <section className="land-section land-hot mf-wrap" aria-labelledby="land-rules">
        <h2 id="land-rules">Meeting strangers should come with some ground rules</h2>
        <ul>{RULES.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ul>
      </section>

      <section className="land-section land-host mf-wrap" aria-labelledby="land-hosting">
        <div>
          <h2 id="land-hosting">Got a terrace and enough chai? You&apos;re a host.</h2>
          <p>Choose the day, the group size and who gets in. Keep it free, or set a price that guests pay straight to you.</p>
          <a className="mf-btn" href="/host/">Host a gathering</a>
        </div>
        <Cover category="Social" photo="/images/landing/chai.webp" alt="Chai in a clay cup" />
      </section>

      <section className="land-section land-sunk land-faq mf-wrap" aria-labelledby="land-questions">
        <h2 id="land-questions">Before you go</h2>
        <div>{QUESTIONS.map(([question, answer], i) => <details key={question} open={i === 0}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      </section>
    </main>

    <footer className="land-footer mf-wrap">
      <Wordmark />
      <nav aria-label="Policies">{footerLinks.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
    </footer>
  </div>;
}
