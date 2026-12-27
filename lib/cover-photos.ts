import { browseCategory } from "@/lib/live-categories";

/** Photos for gatherings whose host hasn't added one. The credits are in photo-credits.json. */
const DEFAULTS: Record<string, string> = {
  Games: "games", Food: "food", Outdoors: "outdoors", Sports: "sports", Creative: "creative", Music: "music", Tech: "tech",
  Books: "books", Film: "film", Wellness: "wellness", Social: "social", Learning: "learning", Volunteering: "volunteering", Other: "other",
};

/** A title that names something we have a closer photo of, within its category: a chess night shouldn't show a carrom board. */
const CLOSER: Record<string, Array<[RegExp, string]>> = {
  Games: [[/\bchess\b/i, "chess"]],
  Food: [[/\b(cook|cooking|dosa|street food|langar)\b/i, "demo/dosa"], [/\b(chai|tea|coffee)\b/i, "social"]],
  Outdoors: [[/\b(cycl\w*|bike|biking)\b/i, "cycling"], [/\b(run|runs|running|jog|jogging)\b/i, "running"], [/\b(picnic|park|garden|gardens|heritage|sketch\w*)\b/i, "demo/lodhi"], [/\bkites?\b/i, "other"]],
  Sports: [[/\bbadminton\b/i, "demo/badminton"], [/\b(run|runs|running|jog|jogging|marathon)\b/i, "running"], [/\bcycl\w*\b/i, "cycling"], [/\byoga\b/i, "demo/yoga"]],
  Creative: [[/\b(rangoli|pookalam|flower|flowers|garland)\b/i, "demo/pookalam"]],
  Music: [[/\b(band|gig|open mic|rock|indie|karaoke)\b/i, "demo/openmic"]],
  Books: [[/\b(swap|stall|exchange|shop|fair)\b/i, "demo/bookstall"]],
  Wellness: [[/\b(run|runs|running|jog|jogging)\b/i, "running"]],
};

/** The photo to show when there is none. It depends only on what's written, so a host's preview is what gets published. */
export function coverPhoto({ category, title = "" }: { category: string; title?: string }) {
  // "Chess" is an older category of its own, now browsed under Games.
  const name = browseCategory(category);
  const slug = CLOSER[name]?.find(([words]) => words.test(`${title} ${category}`))?.[1] || DEFAULTS[name] || DEFAULTS.Other;
  return { src: `/images/${slug}.webp`, small: `/images/${slug}-small.webp` };
}
