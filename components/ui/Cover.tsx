"use client";

import { useCallback, useState } from "react";
import { thumbnailUrl } from "@/components/live/LiveArt";
import { coverPhoto } from "@/lib/cover-photos";
import { browseCategory } from "@/lib/live-categories";
import { dayBlock } from "@/lib/formatters";

/** The day and date, e.g. "Sun 3", cut out of the corner of a cover. */
export function DateBlock({ date }: { date: string }) {
  const { weekday, day } = dayBlock(date);
  return <time className="mf-date" dateTime={date}><small>{weekday}</small><b>{day}</b></time>;
}

type Props = { event: { category: string; title?: string; photo?: string }; date?: string; alt?: string; thumbnail?: boolean };

/**
 * A gathering's cover. Hosts upload anything, so this never relies on a good photo:
 * tall photos and posters are shown whole on a blurred copy of themselves, and a missing
 * or broken one is replaced by a photo of the kind of gathering it is. Type is only for when nothing loads.
 */
export default function Cover({ event: { category, title, photo }, date, alt = "", thumbnail = false }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const [tall, setTall] = useState(false);
  // Covers uploaded before thumbnails existed only have the full photo.
  const uploaded = photo && [thumbnail ? thumbnailUrl(photo) : photo, photo].find((url) => !failed.includes(url));
  const ours = coverPhoto({ category, title })[thumbnail ? "small" : "src"];
  const src = uploaded || (failed.includes(ours) ? undefined : ours);

  const settle = useCallback((img: HTMLImageElement | null) => {
    if (!img?.complete) return;
    if (img.naturalWidth) setTall(img.naturalHeight > img.naturalWidth * 1.1);
    else { const url = img.getAttribute("src")!; setFailed((all) => all.includes(url) ? all : [...all, url]); }
  }, []);

  const name = browseCategory(category);
  return <div className="mf-cover" data-tall={(uploaded && tall) || undefined} data-ours={!uploaded || undefined}>
    {src ? <>
      {uploaded && tall && <img className="mf-cover-backdrop" src={src} alt="" />}
      {/* The ref covers photos that loaded, or failed, before the page became interactive. */}
      <img key={src} ref={settle} className="mf-cover-photo" src={src} alt={uploaded ? alt : ""} loading={thumbnail ? "lazy" : "eager"} decoding="async"
        onLoad={(e) => settle(e.currentTarget)} onError={(e) => settle(e.currentTarget)} />
    </> : <div className="mf-cover-type" aria-hidden="true" style={{ "--letters": name.length } as React.CSSProperties}><span>{name}</span></div>}
    {date && <DateBlock date={date} />}
  </div>;
}
