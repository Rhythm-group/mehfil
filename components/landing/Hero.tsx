"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { DateBlock } from "@/components/ui/Cover";
import { placeLabel, priceLabel } from "@/components/ui/GatheringCard";
import { dayBlock, timeLabel } from "@/lib/formatters";
import type { Example } from "@/lib/landing-examples";

const TURN = 3800, AFTER_PICKING = 8000;

const Caption = ({ example }: { example: Example }) => <><b>Example</b> {example.title}. {dayBlock(example.date).weekday} {timeLabel(example.time)}, {placeLabel(example)}. {priceLabel(example)}.</>;

/**
 * The photos take turns opening up, and the headline becomes that gathering. Tapping one picks it.
 * Every headline and caption is laid out unseen, so the page below never moves when they change.
 */
export default function Hero({ examples }: { examples: Example[] }) {
  const [picked, setPicked] = useState(examples[0].id);
  /** Null until we know whether this person wants motion; then whether the photos take turns. */
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [held, setHeld] = useState(false); // Out of view, or being used from the keyboard.
  const [byHand, setByHand] = useState(false);
  const [moved, setMoved] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const example = examples.find((e) => e.id === picked)!;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(true);
    if (!("IntersectionObserver" in window)) return;
    const seen = new IntersectionObserver(([entry]) => setHeld(!entry.isIntersecting), { threshold: .2 });
    seen.observe(strip.current!);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || held) return;
    const timer = window.setTimeout(() => {
      // Phones show fewer photos, so only those on screen take a turn.
      const shown = examples.filter((_, i) => (strip.current?.children[i] as HTMLElement | undefined)?.offsetWidth);
      const next = shown[(shown.findIndex((e) => e.id === picked) + 1) % shown.length];
      if (next) { setPicked(next.id); setByHand(false); setMoved(true); }
    }, byHand ? AFTER_PICKING : TURN);
    return () => window.clearTimeout(timer);
  }, [playing, held, byHand, picked, examples]);

  return <section className="land-hero mf-wrap" aria-labelledby="land-title">
    <div className="land-say">
      {/* Read out only when someone picks a photo, not each time one takes its turn. */}
      <h1 id="land-title" className="land-stack" aria-live={byHand ? "polite" : "off"}>
        <span>{example.headline!.split(" ").map((word, i) => <Fragment key={`${picked}-${i}`}>{i > 0 && " "}<span className="land-word"><span style={{ "--i": i } as React.CSSProperties}>{word}</span></span></Fragment>)}</span>
        {examples.map((e) => <span key={e.id} className="land-unseen" aria-hidden="true">{e.headline}</span>)}
      </h1>
      <div>
        <p>Small gatherings hosted by people in your city. Pick one, get a place, turn up.</p>
        <div className="land-actions">
          <a className="mf-btn" href="#gatherings">See what&apos;s on</a>
          <a className="mf-btn mf-btn--quiet" href="/host/">Host one</a>
        </div>
      </div>
    </div>
    <div className="land-strip" ref={strip} role="group" aria-label="Example gatherings" data-playing={playing || undefined} data-moved={moved || undefined}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) setHeld(true); }} onBlur={() => setHeld(false)}>
      {examples.map((e, i) => <button key={e.id} type="button" aria-pressed={e.id === picked} aria-label={e.title} style={{ "--i": i } as React.CSSProperties} onClick={() => { setPicked(e.id); setByHand(true); setMoved(true); }}>
        <img src={e.photo} alt="" fetchPriority={i ? undefined : "high"} />
        <DateBlock date={e.date} />
      </button>)}
    </div>
    <div className="land-under">
      <p className="land-caption land-stack">
        <span><Caption example={example} /></span>
        {examples.map((e) => <span key={e.id} className="land-unseen" aria-hidden="true"><Caption example={e} /></span>)}
      </p>
      {playing !== null && <button type="button" className="land-pause" aria-label={playing ? "Pause the photos" : "Play the photos"} onClick={() => setPlaying(!playing)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d={playing ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5v14l11-7z"} /></svg>
      </button>}
    </div>
  </section>;
}
