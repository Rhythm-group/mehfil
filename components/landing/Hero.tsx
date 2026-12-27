"use client";

import { useState } from "react";
import { DateBlock } from "@/components/ui/Cover";
import { placeLabel, priceLabel } from "@/components/ui/GatheringCard";
import { dayBlock, timeLabel } from "@/lib/formatters";
import type { Example } from "@/lib/landing-examples";

/** Tap a photo: it opens up and the headline becomes that gathering. */
export default function Hero({ examples }: { examples: Example[] }) {
  const [picked, setPicked] = useState(examples[0].id);
  const example = examples.find((e) => e.id === picked)!;
  return <section className="land-hero mf-wrap" aria-labelledby="land-title">
    <div className="land-say">
      <h1 id="land-title" aria-live="polite">{example.headline}</h1>
      <div>
        <p>Small gatherings hosted by people in your city. Pick one, get a place, turn up.</p>
        <div className="land-actions">
          <a className="mf-btn" href="#gatherings">See what&apos;s on</a>
          <a className="mf-btn mf-btn--quiet" href="/host/">Host one</a>
        </div>
      </div>
    </div>
    <div className="land-strip" role="group" aria-label="Example gatherings">
      {examples.map((e, i) => <button key={e.id} type="button" aria-pressed={e.id === picked} aria-label={e.title} onClick={() => setPicked(e.id)}>
        <img src={e.photo} alt="" fetchPriority={i ? undefined : "high"} />
        <DateBlock date={e.date} />
      </button>)}
    </div>
    <p className="land-caption"><b>Example</b> {example.title}. {dayBlock(example.date).weekday} {timeLabel(example.time)}, {placeLabel(example)}. {priceLabel(example)}.</p>
  </section>;
}
