/**
 * Mehfil's own drawings and icons. Objects, not characters: the things people actually gather
 * around. All flat vectors on a 120×120 grid with the theme's ink, orange, marigold, sage and cream.
 */
const INK = "#171514", ORANGE = "#f2793a", MARIGOLD = "#f4b740", SAGE = "#2f7d6d", CREAM = "#fff4e6", CLAY = "#c96b3f";

export type ArtName = "chai" | "cricket" | "carrom" | "tabla" | "book" | "sketch" | "marigold";

const drawings: Record<ArtName, React.ReactNode> = {
  // Cutting chai in a clay kulhad.
  chai: <>
    <path d="M46 12c-8 9 7 13-1 23M64 8c-9 11 8 15 0 27M81 14c-7 8 6 12-1 21" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity=".35" />
    <path d="M28 46h64l-9 56c-1 6-6 10-12 10H49c-6 0-11-4-12-10Z" fill={CLAY} />
    <ellipse cx="60" cy="46" rx="32" ry="9" fill="#a6522c" />
    <ellipse cx="60" cy="47" rx="25" ry="5.5" fill="#d99a5b" />
    <path d="M36 68h48M39 84h42" stroke={CREAM} strokeWidth="4" strokeLinecap="round" opacity=".55" />
  </>,
  cricket: <>
    <g transform="rotate(38 60 60)">
      <rect x="53" y="4" width="14" height="34" rx="6" fill={INK} />
      <path d="M55 12h10M55 20h10M55 28h10" stroke={ORANGE} strokeWidth="3" />
      <path d="M46 38c4-5 24-5 28 0v68c0 6-4 9-8 9H54c-4 0-8-3-8-9Z" fill="#e9c48c" />
      <path d="M60 46v62" stroke="#c99c5c" strokeWidth="4" strokeLinecap="round" />
    </g>
    <circle cx="28" cy="88" r="19" fill="#c23b2e" />
    <path d="M15 76c14 4 24 14 26 26" fill="none" stroke={CREAM} strokeWidth="3" strokeDasharray="1 5" strokeLinecap="round" />
  </>,
  carrom: <>
    <rect x="8" y="8" width="104" height="104" rx="14" fill={CLAY} />
    <rect x="19" y="19" width="82" height="82" rx="6" fill="#f3d9a8" />
    {[[27, 27], [93, 27], [27, 93], [93, 93]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="7.5" fill={INK} />)}
    <circle cx="60" cy="60" r="21" fill="none" stroke={CLAY} strokeWidth="2.5" />
    <circle cx="60" cy="60" r="6.5" fill="#c23b2e" />
    {[0, 60, 120, 180, 240, 300].map((a, i) => <circle key={a} cx={60 + 12.5 * Math.cos((a * Math.PI) / 180)} cy={60 + 12.5 * Math.sin((a * Math.PI) / 180)} r="6" fill={i % 2 ? INK : CREAM} stroke={INK} strokeWidth="1.2" />)}
    <circle cx="60" cy="87" r="9" fill={SAGE} />
    <circle cx="60" cy="87" r="4" fill="none" stroke={CREAM} strokeWidth="1.6" />
  </>,
  tabla: <>
    <path d="M14 46h46l-4 48c-1 9-10 14-19 14s-18-5-19-14Z" fill={CLAY} />
    <path d="M17 48l8 52M27 52l10 54M37 52V106M47 52l-10 54M57 48l-8 52" stroke={CREAM} strokeWidth="2" opacity=".75" />
    <ellipse cx="37" cy="46" rx="23" ry="9" fill={CREAM} stroke={INK} strokeWidth="3" />
    <ellipse cx="37" cy="46" rx="10" ry="4" fill={INK} />
    <path d="M64 58h44c4 22-5 46-22 46S60 80 64 58Z" fill="#8f9aa3" />
    <path d="M70 62l9 38M86 64v38M102 62l-9 38" stroke={CREAM} strokeWidth="2" opacity=".75" />
    <ellipse cx="86" cy="58" rx="22" ry="8.5" fill={CREAM} stroke={INK} strokeWidth="3" />
    <ellipse cx="89" cy="57" rx="9" ry="3.6" fill={INK} />
  </>,
  book: <>
    <path d="M8 30c18-9 38-8 52 4 14-12 34-13 52-4v66c-18-7-38-6-52 6-14-12-34-13-52-6Z" fill={SAGE} />
    <path d="M15 27c16-6 33-5 45 7v60c-12-10-29-11-45-6Z" fill={CREAM} />
    <path d="M105 27c-16-6-33-5-45 7v60c12-10 29-11 45-6Z" fill="#fbe8d0" />
    <path d="M24 42c9-2 19-1 26 3M24 55c9-2 19-1 26 3M24 68c9-2 19-1 26 3M70 45c7-4 17-5 26-3M70 58c7-4 17-5 26-3" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity=".3" />
    <path d="M82 70v30l7-6 7 6V68Z" fill={ORANGE} />
  </>,
  sketch: <>
    <g transform="rotate(-8 55 62)">
      <rect x="18" y="18" width="70" height="90" rx="8" fill={CREAM} stroke={INK} strokeWidth="3" />
      {[30, 42, 54, 66, 78].map((x) => <path key={x} d={`M${x} 13v11`} stroke={INK} strokeWidth="4" strokeLinecap="round" />)}
      <path d="M31 84c6-22 12-30 19-30s8 12 13 12 7-7 12-12" fill="none" stroke={SAGE} strokeWidth="4" strokeLinecap="round" />
      <circle cx="68" cy="42" r="8" fill={MARIGOLD} />
    </g>
    <g transform="rotate(34 92 68)">
      <rect x="86" y="24" width="13" height="66" fill={ORANGE} />
      <rect x="86" y="18" width="13" height="9" rx="3" fill={INK} />
      <path d="M86 90h13l-6.5 17Z" fill="#e9c48c" /><path d="M90.5 101h4l-2 6Z" fill={INK} />
    </g>
  </>,
  marigold: <>
    {Array.from({ length: 14 }, (_, i) => <ellipse key={i} cx="60" cy="28" rx="13" ry="24" fill={i % 2 ? ORANGE : MARIGOLD} transform={`rotate(${(i * 360) / 14} 60 60)`} />)}
    {Array.from({ length: 10 }, (_, i) => <ellipse key={i} cx="60" cy="42" rx="9" ry="16" fill={i % 2 ? MARIGOLD : "#f8cc62"} transform={`rotate(${i * 36 + 18} 60 60)`} />)}
    <circle cx="60" cy="60" r="12" fill={ORANGE} />
  </>,
};

export function Drawing({ name, size = 120, className }: { name: ArtName; size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">{drawings[name]}</svg>;
}

// 24×24 line icons.
const paths = {
  pin: "M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  back: "m15 5-7 7 7 7",
  arrow: "M7 17 17 7M9 7h8v8",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4Z",
  ticket: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4ZM14 8v1M14 12v.5M14 15.5v.5",
  plus: "M12 5v14M5 12h14",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c1-6 15-6 16 0",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  chat: "M4 5h16v11H9l-5 4Z",
  lock: "M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2ZM8 11V8a4 4 0 0 1 8 0v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  shield: "M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6ZM8.5 12l2.500 2.500 4.500-4.500",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c.500-6 12.500-6 13 0M16 4.500a3.500 3.500 0 0 1 0 6.500M18 15c2.500.500 3.500 2 3.500 5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  calendar: "M5 5h14v15H5ZM5 10h14M9 3v4M15 3v4",
  star: "M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.400 2.900 1.100-6.100-4.500-4.200 6.100-.8Z",
  minus: "M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16ZM13 7l4 4",
  share: "M12 15V4M8 7.5l4-4 4 4M5 12v7h14v-7",
  scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16",
  rupee: "M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l7 7",
  photo: "M4 5h16v14H4ZM4 16l5-5 4 4 3-3 4 4M15.5 9h.01",
  close: "M6 6l12 12M18 6 6 18",
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}

export const MOST_DOTS = 20;

/** How full a gathering is at a glance: one dot per place, taken ones filled. Bigger groups get a bar. */
export function SeatDots({ taken, total }: { taken: number; total: number }) {
  if (total > MOST_DOTS) return <span className="seat-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (taken / total) * 100)}%` }} /></span>;
  return <span className="seat-dots" aria-hidden="true">
    {Array.from({ length: total }, (_, i) => <i key={i} data-taken={i < taken || undefined} />)}
  </span>;
}
