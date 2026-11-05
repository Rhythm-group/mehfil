"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";

export interface HeroSectionProps {
  city: string;
  onSelectCategory?: (category: string) => void;
  onExploreClick?: () => void;
}

interface ScatterCard {
  id: string;
  title: string;
  caption: string;
  category: string;
  image: string;
  ratio: "portrait" | "square" | "landscape" | "tall";
  coords: {
    top: string;
    left: string;
    width: string;
  };
  driftClass: string;
  depth: number;
  rotation: number;
  pinColor?: string;
}

const scatterCards: ScatterCard[] = [
  {
    id: "card-chai",
    title: "Chai Gathering",
    caption: "KULLAD CHAI",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    ratio: "portrait",
    coords: { top: "8%", left: "6%", width: "135px" },
    driftClass: "drift-1",
    depth: 1.25,
    rotation: -2.5,
    pinColor: "#c83020",
  },
  {
    id: "card-carrom",
    title: "Carrom Night",
    caption: "BOARD & STRIKER",
    category: "Board games",
    image: "/images/pune-carrom.webp",
    ratio: "square",
    coords: { top: "14%", left: "24%", width: "128px" },
    driftClass: "drift-2",
    depth: 0.85,
    rotation: 2.2,
    pinColor: "#c83020",
  },
  {
    id: "card-walk",
    title: "Morning Garden Walk",
    caption: "SUNRISE TRAIL",
    category: "Outdoors",
    image: "/images/park.webp",
    ratio: "portrait",
    coords: { top: "52%", left: "4%", width: "132px" },
    driftClass: "drift-3",
    depth: 1.5,
    rotation: -3,
    pinColor: "#c83020",
  },
  {
    id: "card-vinyl",
    title: "Vinyl Listening",
    caption: "33 RPM SESSIONS",
    category: "Music",
    image: "/images/vinyl.webp",
    ratio: "portrait",
    coords: { top: "5%", left: "54%", width: "138px" },
    driftClass: "drift-1",
    depth: 0.75,
    rotation: 1.8,
    pinColor: "#c83020",
  },
  {
    id: "card-music",
    title: "Acoustic Roof",
    caption: "ROOFTOP STRUMS",
    category: "Music",
    image: "/images/pune-music.webp",
    ratio: "landscape",
    coords: { top: "7%", left: "77%", width: "155px" },
    driftClass: "drift-2",
    depth: 1.4,
    rotation: -1.8,
    pinColor: "#c83020",
  },
  {
    id: "card-chess",
    title: "Chess on Deck",
    caption: "ENDGAME TACTICS",
    category: "Chess",
    image: "/images/pune-chess.webp",
    ratio: "portrait",
    coords: { top: "36%", left: "85%", width: "132px" },
    driftClass: "drift-3",
    depth: 1.0,
    rotation: 2.8,
    pinColor: "#c83020",
  },
  {
    id: "card-board",
    title: "Board Game Table",
    caption: "CATAN & CHAI",
    category: "Board games",
    image: "/images/board-games.webp",
    ratio: "landscape",
    coords: { top: "75%", left: "22%", width: "152px" },
    driftClass: "drift-2",
    depth: 1.3,
    rotation: -2,
    pinColor: "#c83020",
  },
  {
    id: "card-sports",
    title: "Weekend Badminton",
    caption: "SHUTTLE & SMASH",
    category: "Sports",
    image: "/images/pune-badminton.webp",
    ratio: "square",
    coords: { top: "77%", left: "48%", width: "138px" },
    driftClass: "drift-1",
    depth: 0.9,
    rotation: 1.2,
    pinColor: "#c83020",
  },
  {
    id: "card-coding",
    title: "Silent Study & Code",
    caption: "CO-WORK SATURDAYS",
    category: "Study & coding",
    image: "/images/pune-coding.webp",
    ratio: "portrait",
    coords: { top: "68%", left: "79%", width: "135px" },
    driftClass: "drift-3",
    depth: 1.6,
    rotation: -2.6,
    pinColor: "#c83020",
  },
];

// Moodboard string connections between pins (investigative string map)
const moodboardThreads: [string, string][] = [
  ["card-chai", "card-carrom"],
  ["card-carrom", "card-vinyl"],
  ["card-vinyl", "card-music"],
  ["card-music", "card-chess"],
  ["card-chai", "card-walk"],
  ["card-walk", "card-board"],
  ["card-board", "card-sports"],
  ["card-sports", "card-coding"],
  ["card-coding", "card-chess"],
  ["card-carrom", "card-board"],
  ["card-vinyl", "card-sports"],
];

function BoardPin({ pinColor = "#c83020" }: { pinColor?: string }) {
  return (
    <div className="board-pin" aria-hidden="true">
      <svg
        width="22"
        height="26"
        viewBox="0 0 22 26"
        fill="none"
        className="board-pin-svg"
      >
        <ellipse
          cx="11"
          cy="23"
          rx="4.5"
          ry="1.8"
          fill="rgba(0,0,0,0.25)"
          filter="blur(1px)"
        />
        {/* Needle piercing through photo */}
        <path
          d="M11 13 L11 22.5"
          stroke="#2a241c"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Pin base collar / barrel */}
        <path
          d="M7.5 10 L14.5 10 L13 14 L9 14 Z"
          fill="#8e2012"
        />
        {/* Pin head with 3D spherical gradient */}
        <circle cx="11" cy="7.5" r="5.8" fill={pinColor} />
        {/* Glossy specular highlight */}
        <ellipse
          cx="9.2"
          cy="5.6"
          rx="2"
          ry="1.2"
          fill="rgba(255,255,255,0.72)"
          transform="rotate(-30 9.2 5.6)"
        />
      </svg>
    </div>
  );
}

export default function HeroSection({
  city,
  onSelectCategory,
  onExploreClick,
}: HeroSectionProps) {
  const [activeCard, setActiveCard] = useState<string | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 1440, height: 800 });

  // Smooth cursor tracking with lerp interpolation
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafId = useRef<number | null>(null);

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setStageSize({ width: rect.width, height: rect.height });
        }
      }
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  useEffect(() => {
    let active = true;
    const animate = () => {
      const dx = targetPos.current.x - currentPos.current.x;
      const dy = targetPos.current.y - currentPos.current.y;
      if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
        currentPos.current.x += dx * 0.075;
        currentPos.current.y += dy * 0.075;
        setMousePos({
          x: Math.round(currentPos.current.x * 1000) / 1000,
          y: Math.round(currentPos.current.y * 1000) / 1000,
        });
      }
      if (active) {
        rafId.current = requestAnimationFrame(animate);
      }
    };
    rafId.current = requestAnimationFrame(animate);

    return () => {
      active = false;
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const normX = (e.clientX - rect.left) / rect.width - 0.5;
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    targetPos.current = {
      x: Math.max(-0.5, Math.min(0.5, normX)),
      y: Math.max(-0.5, Math.min(0.5, normY)),
    };
  };

  const handleMouseLeave = () => {
    targetPos.current = { x: 0, y: 0 };
  };

  // Helper to compute dynamic pin coordinates for each card
  const pinPositions = useMemo(() => {
    const parseCoord = (val: string, total: number) => {
      if (val.endsWith("%")) return (parseFloat(val) / 100) * total;
      return parseFloat(val) || 0;
    };

    const map: Record<string, { x: number; y: number }> = {};
    scatterCards.forEach((card) => {
      const baseX = parseCoord(card.coords.left, stageSize.width);
      const baseY = parseCoord(card.coords.top, stageSize.height);
      const cardW = parseCoord(card.coords.width, stageSize.width);
      const shiftX = mousePos.x * card.depth * 34;
      const shiftY = mousePos.y * card.depth * 34;
      map[card.id] = {
        x: baseX + cardW / 2 + shiftX,
        y: baseY + shiftY + 5, // needle puncture location at the top edge of card
      };
    });
    return map;
  }, [stageSize, mousePos]);

  return (
    <section
      ref={containerRef}
      className="hero-scatter-container"
      aria-label="Mehfil Hero"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Interactive Cursor Parallax Background Layers */}
      <div
        className="hero-interactive-ambient-glow"
        style={{
          transform: `translate3d(${mousePos.x * -40}px, ${mousePos.y * -40}px, 0)`,
        }}
        aria-hidden="true"
      />
      <div
        className="hero-interactive-grid"
        style={{
          transform: `translate3d(${mousePos.x * 20}px, ${mousePos.y * 20}px, 0)`,
        }}
        aria-hidden="true"
      />

      {/* Moodboard Connecting Threads (Red String Map SVG Overlay) */}
      <svg
        className="hero-moodboard-threads"
        viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
        aria-hidden="true"
      >
        <defs>
          <filter id="stringShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#2a241c" floodOpacity="0.22" />
          </filter>
        </defs>
        {moodboardThreads.map(([fromId, toId], idx) => {
          const p1 = pinPositions[fromId];
          const p2 = pinPositions[toId];
          if (!p1 || !p2) return null;

          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          // Subtle physical drape / catenary sag
          const sag = Math.min(32, Math.max(10, dist * 0.05));
          const pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${midX.toFixed(1)} ${(midY + sag).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
          const isHighlighted = activeCard === fromId || activeCard === toId;

          return (
            <path
              key={`thread-${idx}`}
              d={pathD}
              className={`moodboard-string ${isHighlighted ? "is-highlighted" : ""}`}
              filter="url(#stringShadow)"
            />
          );
        })}
      </svg>

      {/* Desktop Floating Scatter Cards with Board Pins */}
      <div className="hero-scatter-stage" aria-hidden="true">
        {scatterCards.map((card) => {
          const isFocused = activeCard === card.id;
          const shiftX = mousePos.x * card.depth * 34;
          const shiftY = mousePos.y * card.depth * 34;
          const rot = card.rotation + mousePos.x * 3;

          return (
            <div
              key={card.id}
              className={`hero-floating-card ${card.ratio} ${card.driftClass} ${
                isFocused ? "is-focused" : ""
              }`}
              style={{
                top: card.coords.top,
                left: card.coords.left,
                width: card.coords.width,
                transform: `translate3d(${shiftX}px, ${shiftY}px, 0) rotate(${rot}deg)${
                  isFocused ? " translateY(-8px) scale(1.06)" : ""
                }`,
              }}
              onMouseEnter={() => setActiveCard(card.id)}
              onMouseLeave={() => setActiveCard(null)}
              onClick={() => onSelectCategory && onSelectCategory(card.category)}
              title={`Browse ${card.category}`}
            >
              {/* Pushpin at top center of photo */}
              <BoardPin pinColor={card.pinColor} />

              <div className="hero-card-media">
                <img
                  src={card.image}
                  alt={card.title}
                  loading="eager"
                  decoding="async"
                />
              </div>
              <div className="hero-card-caption">
                <span className="caption-dash">—</span>
                <span className="caption-text">{card.caption}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Central Typographic Lockup */}
      <div className="hero-center-lockup">
        <h1 className="hero-editorial-title">
          Find Gatherings<br />Wherever You Are
        </h1>

        <p className="hero-editorial-sub">
          &amp; GATHER IN GOOD COMPANY
        </p>

        <div className="hero-editorial-actions">
          <button
            className="hero-badge-pill"
            onClick={onExploreClick}
            aria-label="Explore gatherings below"
          >
            <span className="badge-sparkle">✳</span>
            <span>
              {city.trim()
                ? `Exploring ${city.trim()}`
                : "Small circles across India"}
            </span>
            <span className="badge-arrow">↓</span>
          </button>
        </div>
      </div>

      {/* Mobile/Tablet Responsive Mosaic with Pushpins */}
      <div className="hero-mobile-mosaic hero-mobile-strip" aria-label="Featured gathering previews">
        <div className="hero-mobile-track">
          {scatterCards.map((card) => (
            <button
              key={`mob-${card.id}`}
              type="button"
              className="hero-mobile-card"
              onClick={() => onSelectCategory && onSelectCategory(card.category)}
            >
              <BoardPin pinColor={card.pinColor} />
              <div className="hero-mobile-img-box">
                <img src={card.image} alt={card.title} loading="lazy" />
              </div>
              <span className="hero-mobile-caption">
                — {card.caption}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
