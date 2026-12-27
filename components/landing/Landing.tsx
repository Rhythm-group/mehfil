import Cover from "@/components/ui/Cover";
import SiteFooter from "@/components/ui/SiteFooter";
import Wordmark from "@/components/ui/Wordmark";
import type { Example } from "@/lib/landing-examples";
import type { FeedPage } from "@/types/domain";
import Arrivals from "./Arrivals";
import Browse from "./Browse";
import Goodbye from "./Goodbye";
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

// Answers must match the terms (app/legal) and what the app does.
const QUESTIONS = [
  ["Can I come alone?", "Yes. There are 20 people at most, and the guest chat opens once you have a place, so you can say hello before you go."],
  ["How do I know who's hosting?", "Every host proves their ID through DigiLocker first. Their profile shows how many gatherings they've hosted, and their rating once enough guests have left one."],
  ["What does it cost?", "It's free unless the host shows a price. You pay the host, either at the venue or online through Razorpay. Paying online adds a small fee, and you see it before you pay."],
  ["Can I bring a friend?", "If the host allows it, you can add one friend when you ask to join. They accept your invite from their own Mehfil account."],
  ["What if I can't make it?", "Give up your place in the app so someone else can take it. Do it more than 24 hours before the start and you get back what you paid for your place, but not the online payment fee. After that, there's no refund."],
  ["What if the host cancels?", "We tell you straight away. If you paid online, you get everything back automatically, usually within 5 to 7 working days. If you paid in person, the host gives it back to you."],
  ["What if something feels wrong?", "You can leave at any time. Report the person or the gathering in the app: it goes to our team, not to them. If you're in danger, call 112 first."],
  ["Can I host one?", "Yes, once you've filled in your profile and verified your ID with DigiLocker. You choose the day, the group size and who gets in."],
];

/** The front page, and where people without an account browse. Signed-in people go to Discover. */
export default function Landing({ initialFeed, examples }: { initialFeed: FeedPage | null; examples: Example[] }) {
  return <div className="mf mf-root land">
    <SkipWhenSignedIn />
    <Arrivals />
    <header className="land-header mf-wrap">
      <a className="land-home" href="/"><Wordmark /></a>
      <nav aria-label="Main navigation"><a href="#gatherings">What&apos;s on</a><a href="/host/">Host</a></nav>
      <a className="mf-btn mf-btn--small mf-btn--quiet" href="/signin/">Join or sign in</a>
    </header>

    <Goodbye />

    <main>
      <Hero examples={examples.filter((e) => e.headline)} />

      <section className="land-section mf-wrap" id="gatherings" aria-labelledby="land-soon">
        <h2 id="land-soon">Coming up</h2>
        <Browse initialFeed={initialFeed} examples={[...examples].reverse().slice(0, 6)} />
      </section>

      <section className="land-section land-sunk mf-wrap" aria-labelledby="land-week">
        <h2 id="land-week">Spot it Wednesday, be there Sunday</h2>
        <ol className="land-week">{WEEK.map(({ day, title, text, message }, i) => <li key={day} data-arrive style={{ "--i": i } as React.CSSProperties}>
          <div className="land-day">{day}</div>
          <div><h3>{title}</h3><p>{text}</p>{message && <p className="land-message">{message}</p>}</div>
        </li>)}</ol>
      </section>

      <section className="land-section land-hot mf-wrap" aria-labelledby="land-rules">
        <h2 id="land-rules">Meeting strangers should come with some ground rules</h2>
        <ul>{RULES.map(([title, text], i) => <li key={title} data-arrive style={{ "--i": i } as React.CSSProperties}><h3>{title}</h3><p>{text}</p></li>)}</ul>
      </section>

      <section className="land-section land-host mf-wrap" aria-labelledby="land-hosting">
        <div>
          <h2 id="land-hosting">Got a terrace and enough chai? You&apos;re a host.</h2>
          <p>Choose the day, the group size and who gets in. Keep it free, or set a price that guests pay straight to you.</p>
          <a className="mf-btn" href="/host/">Host a gathering</a>
        </div>
        <Cover event={{ category: "Social", photo: "/images/landing/chai.webp" }} alt="Chai in a clay cup" />
      </section>

      <section className="land-section land-sunk land-faq mf-wrap" aria-labelledby="land-questions">
        <h2 id="land-questions">Before you go</h2>
        <div>{QUESTIONS.map(([question, answer], i) => <details key={question} open={i === 0}><summary><h3>{question}</h3></summary><p>{answer}</p></details>)}</div>
      </section>
    </main>

    <SiteFooter big />
  </div>;
}
