import type { Event } from "@/types/domain";
import { browseCategory } from "@/lib/live-categories";

// 24×24 line icons, one per browse category.
export const icons: Record<string, string> = {
  Games: "M5 5h14v14H5ZM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01",
  Food: "M4 11h16a8 8 0 0 1-16 0ZM9 7c0-1 1-1.5 1-3M14 7c0-1 1-1.5 1-3",
  Outdoors: "M12 3 4 13h4l-5 6h18l-5-6h4ZM12 19v3",
  Sports: "M7 4h10v5a5 5 0 0 1-10 0ZM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8M10 18h4",
  Creative: "M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.5-4-8-9-8ZM7.5 11h.01M10 7h.01M15 7.5h.01",
  Music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  Tech: "M3 4h18v13H3ZM1 21h22M8 8l-3 3 3 3m8-6 3 3-3 3",
  Books: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2ZM4 21V5M8 7h7",
  Film: "M3 5h18v14H3ZM7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4",
  Wellness: "M5 19C5 10 11 4 20 4c0 9-6 15-15 15ZM5 19l8-8",
  Social: "M4 5h11v8H8l-4 3ZM9 16h7l4 3v-9h-2",
  Learning: "M2 9l10-5 10 5-10 5ZM6 11v5c3 2 9 2 12 0v-5M22 9v6",
  Volunteering: "M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z",
  Other: "M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z",
};

export const hues: Record<string, number> = {
  Games: 28, Food: 12, Outdoors: 140, Sports: 200, Creative: 320, Music: 270, Tech: 220,
  Books: 35, Film: 350, Wellness: 160, Social: 250, Learning: 190, Volunteering: 0, Other: 60,
};

/** The 800 px card version saved next to an uploaded cover (cover.jpg → cover-thumb.jpg). */
export function thumbnailUrl(photo: string) {
  return /\/event-covers\/.+\.(jpe?g|png|webp)$/i.test(photo) ? photo.replace(/\.(jpe?g|png|webp)$/i, "-thumb.jpg") : photo;
}

/** Covers uploaded before thumbnails existed have none: fall back to the full photo. */
function fallBackToFull(img: HTMLImageElement | null, full: string) {
  if (!img) return;
  const swap = () => { if (img.src !== full) img.src = full; };
  img.addEventListener("error", swap, { once: true });
  // The error may have fired before the page became interactive.
  if (img.complete && img.naturalWidth === 0) swap();
}

export default function LiveArt({ event, thumbnail = false }: { event: Event; thumbnail?: boolean }) {
  const category = browseCategory(event.category);
  if (event.photo) {
    const src = thumbnail ? thumbnailUrl(event.photo) : event.photo;
    return <div className="live-art"><img src={src} alt={`Photo for ${event.title}`} loading="lazy" decoding="async"
      ref={src === event.photo ? undefined : (img) => fallBackToFull(img, event.photo!)} /></div>;
  }
  return (
    <div className="live-art live-art--icon" role="img" aria-label={`${category} gathering`}
      style={{ "--art-hue": hues[category] ?? 60 } as React.CSSProperties}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round"><path d={icons[category] || icons.Other} /></svg>
    </div>
  );
}
