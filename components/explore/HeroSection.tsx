"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";

export interface HeroSectionProps {
  city: string;
  onSelectCategory?: (category: string) => void;
  onExploreClick?: () => void;
}

interface PolaroidCard {
  id: string;
  title: string;
  date: string;
  caption: string;
  category: string;
  image: string;
  coords: {
    top: string;
    left: string;
    width: string;
  };
  rotation: number;
  depth: number;
  pinSide: "left" | "right";
  pinPercentY: number;
}

const polaroidCards: PolaroidCard[] = [
  {
    id: "card-chai",
    title: "Chai Gathering",
    date: "September 17th",
    caption: "Kullad Chai",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    coords: { top: "6%", left: "12%", width: "162px" },
    rotation: -3.5,
    depth: 1.15,
    pinSide: "right",
    pinPercentY: 0.44,
  },
  {
    id: "card-music",
    title: "Acoustic Rooftop",
    date: "September 18th",
    caption: "Rooftop Strums",
    category: "Music",
    image: "/images/pune-music.webp",
    coords: { top: "10%", left: "71%", width: "168px" },
    rotation: 3.2,
    depth: 0.9,
    pinSide: "left",
    pinPercentY: 0.42,
  },
  {
    id: "card-carrom",
    title: "Carrom Night",
    date: "September 19th",
    caption: "Board & Striker",
    category: "Board games",
    image: "/images/pune-carrom.webp",
    coords: { top: "42%", left: "7%", width: "172px" },
    rotation: -4.8,
    depth: 1.3,
    pinSide: "right",
    pinPercentY: 0.46,
  },
  {
    id: "card-board",
    title: "Board Games",
    date: "September 19th",
    caption: "Catan & Chai",
    category: "Board games",
    image: "/images/board-games.webp",
    coords: { top: "56%", left: "42%", width: "166px" },
    rotation: 3.6,
    depth: 1.05,
    pinSide: "left",
    pinPercentY: 0.48,
  },
  {
    id: "card-chess",
    title: "Chess on Deck",
    date: "September 20th",
    caption: "Endgame Tactics",
    category: "Chess",
    image: "/images/pune-chess.webp",
    coords: { top: "58%", left: "74%", width: "170px" },
    rotation: 2.8,
    depth: 1.25,
    pinSide: "left",
    pinPercentY: 0.45,
  },
];

// Single intentional string journey matching the reference:
// Card 1 (top-left) -> Card 2 (top-right) -> Card 3 (mid-left) -> Card 4 (center-bottom) -> Anchor Pin -> Card 5 (bottom-right)
const stringConnections: [string, string][] = [
  ["card-chai", "card-music"],
  ["card-music", "card-carrom"],
  ["card-carrom", "card-board"],
  ["card-board", "anchor-pin"],
  ["anchor-pin", "card-chess"],
];

function VioletPushPin() {
  return (
    <div className="violet-pin" aria-hidden="true">
      <svg
        width="26"
        height="30"
        viewBox="0 0 26 30"
        fill="none"
        className="violet-pin-svg"
      >
        <defs>
          <radialGradient
            id="purpleBeadGrad"
            cx="35%"
            cy="32%"
            r="65%"
            fx="35%"
            fy="32%"
          >
            <stop offset="0%" stopColor="#d8b4fe" />
            <stop offset="25%" stopColor="#a855f7" />
            <stop offset="65%" stopColor="#7c3aed" />
            <stop offset="90%" stopColor="#581c87" />
            <stop offset="100%" stopColor="#3b0764" />
          </radialGradient>
        </defs>

        {/* Pin cast shadow on surface */}
        <ellipse
          cx="14"
          cy="26"
          rx="6"
          ry="2.4"
          fill="rgba(26, 22, 18, 0.28)"
        />

        {/* Needle shaft */}
        <path
          d="M13 14 L13 25"
          stroke="#374151"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* 3D Violet Bead */}
        <circle
          cx="13"
          cy="12"
          r="8"
          fill="url(#purpleBeadGrad)"
        />

        {/* Specular gloss highlight reflection */}
        <ellipse
          cx="10.5"
          cy="9.5"
          rx="2.6"
          ry="1.6"
          fill="rgba(255, 255, 255, 0.85)"
          transform="rotate(-30 10.5 9.5)"
        />
        <circle cx="15.2" cy="14.8" r="0.75" fill="rgba(255,255,255,0.4)" />
      </svg>
    </div>
  );
}

function WashiTape() {
  return (
    <div className="washi-tape-strip" aria-hidden="true">
      <svg
        width="125"
        height="56"
        viewBox="0 0 125 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="tapeShadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="1" dy="3" stdDeviation="2.5" floodColor="#2a241c" floodOpacity="0.14" />
          </filter>
        </defs>
        {/* Jagged torn edges left and right */}
        <path
          d="M 6 4 
             L 118 2 
             L 121 9 L 117 16 L 122 23 L 116 30 L 120 37 L 115 44 L 119 50 L 114 54
             L 5 52 
             L 8 46 L 3 39 L 7 32 L 2 25 L 6 18 L 1 11 Z"
          fill="#c0d4bb"
          fillOpacity="0.82"
          filter="url(#tapeShadow)"
        />
        {/* Fiber texture lines */}
        <path
          d="M 12 11 L 110 9 M 15 25 L 108 23 M 10 39 L 110 37"
          stroke="#9db996"
          strokeWidth="0.8"
          strokeDasharray="4 6"
          strokeOpacity="0.5"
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
  const [stageSize, setStageSize] = useState({ width: 1440, height: 850 });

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
      if (active) rafId.current = requestAnimationFrame(animate);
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

  // Helper to compute pin coordinates for each polaroid and the anchor pin
  const pinPositions = useMemo(() => {
    const parseCoord = (val: string, total: number) => {
      if (val.endsWith("%")) return (parseFloat(val) / 100) * total;
      return parseFloat(val) || 0;
    };

    const map: Record<string, { x: number; y: number }> = {};
    polaroidCards.forEach((card) => {
      const baseX = parseCoord(card.coords.left, stageSize.width);
      const baseY = parseCoord(card.coords.top, stageSize.height);
      const cardW = parseCoord(card.coords.width, stageSize.width);
      const cardH = cardW * 1.34; // standard polaroid proportion
      const shiftX = mousePos.x * card.depth * 30;
      const shiftY = mousePos.y * card.depth * 30;

      let pinLocalX = cardW / 2;
      let pinLocalY = cardH * card.pinPercentY;
      if (card.pinSide === "right") {
        pinLocalX = cardW - 3;
      } else if (card.pinSide === "left") {
        pinLocalX = 3;
      }

      // Rotate local coordinate around card center
      const rad = (card.rotation * Math.PI) / 180;
      const cx = cardW / 2;
      const cy = cardH / 2;
      const dx = pinLocalX - cx;
      const dy = pinLocalY - cy;
      const rotX = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
      const rotY = cy + dx * Math.sin(rad) + dy * Math.cos(rad);

      map[card.id] = {
        x: baseX + rotX + shiftX,
        y: baseY + rotY + shiftY,
      };
    });

    // Anchor pin positioned at bottom left near brand stamp
    map["anchor-pin"] = {
      x: stageSize.width * 0.33 + mousePos.x * 12,
      y: stageSize.height * 0.84 + mousePos.y * 12,
    };

    return map;
  }, [stageSize, mousePos]);

  return (
    <section
      ref={containerRef}
      className="hero-scatter-container hero-moodboard-board"
      aria-label="Mehfil Hero"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Subtle Paper Texture & Unfolded Creases */}
      <div className="hero-paper-creases" aria-hidden="true" />

      {/* Interactive Cursor Parallax Background Layers */}
      <div
        className="hero-interactive-ambient-glow"
        style={{
          transform: `translate3d(${mousePos.x * -35}px, ${mousePos.y * -35}px, 0)`,
        }}
        aria-hidden="true"
      />
      <div
        className="hero-interactive-grid"
        style={{
          transform: `translate3d(${mousePos.x * 16}px, ${mousePos.y * 16}px, 0)`,
        }}
        aria-hidden="true"
      />

      {/* Top Right Corner Washi Masking Tape */}
      <div
        className="hero-washi-wrap"
        style={{
          transform: `translate3d(${mousePos.x * 10}px, ${mousePos.y * 10}px, 0) rotate(32deg)`,
        }}
        aria-hidden="true"
      >
        <WashiTape />
      </div>

      {/* Hand-Drawn Ink Doodles */}
      {/* 1. Spiral cord above Card 1 */}
      <div
        className="hero-doodle doodle-spiral-wrap"
        style={{
          transform: `translate3d(${mousePos.x * 20}px, ${mousePos.y * 20}px, 0)`,
        }}
        aria-hidden="true"
      >
        <svg width="86" height="80" viewBox="0 0 86 80" fill="none">
          <path
            d="M 12 55 C 18 22, 34 18, 36 36 C 38 52, 24 58, 20 48 C 14 34, 28 16, 48 22 C 64 28, 56 52, 44 54 C 32 56, 40 32, 60 24 C 74 16, 82 36, 72 52 C 62 66, 48 66, 56 48 C 64 30, 80 32, 84 46"
            stroke="#1a1612"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* 2. Floating hearts above Card 2 */}
      <div
        className="hero-doodle doodle-hearts-wrap"
        style={{
          transform: `translate3d(${mousePos.x * -18}px, ${mousePos.y * -18}px, 0)`,
        }}
        aria-hidden="true"
      >
        <svg width="56" height="40" viewBox="0 0 56 40" fill="none">
          <path
            d="M 16 22 C 16 22 8 15 8 9 C 8 5 11 2 15 2 C 18 2 20 5 21 7 C 22 5 24 2 27 2 C 31 2 34 5 34 9 C 34 15 26 22 26 22 L 21 27 Z"
            fill="#1a1612"
            transform="rotate(-15 21 14)"
          />
          <path
            d="M 44 26 C 44 26 38 20 38 15 C 38 12 40 10 43 10 C 45 10 47 12 48 13 C 49 12 51 10 53 10 C 56 10 58 12 58 15 C 58 20 52 26 52 26 L 48 30 Z"
            fill="#1a1612"
            transform="rotate(10 48 20) scale(0.85)"
          />
        </svg>
      </div>

      {/* 3. Sketched orbit rings behind Card 3 */}
      <div
        className="hero-doodle doodle-orbits-wrap"
        style={{
          transform: `translate3d(${mousePos.x * 24}px, ${mousePos.y * 24}px, 0)`,
        }}
        aria-hidden="true"
      >
        <svg width="210" height="130" viewBox="0 0 210 130" fill="none">
          <ellipse
            cx="105"
            cy="65"
            rx="92"
            ry="45"
            stroke="#1a1612"
            strokeWidth="1.4"
            transform="rotate(-18 105 65)"
            opacity="0.85"
          />
          <ellipse
            cx="105"
            cy="65"
            rx="85"
            ry="38"
            stroke="#1a1612"
            strokeWidth="1.2"
            strokeDasharray="6 3"
            transform="rotate(-14 105 65)"
            opacity="0.5"
          />
        </svg>
      </div>

      {/* 4. Candy cane / festive doodle near Card 4 */}
      <div
        className="hero-doodle doodle-cane-wrap"
        style={{
          transform: `translate3d(${mousePos.x * 12}px, ${mousePos.y * 12}px, 0) rotate(22deg)`,
        }}
        aria-hidden="true"
      >
        <svg width="42" height="52" viewBox="0 0 42 52" fill="none">
          <path
            d="M 14 46 L 14 20 C 14 10 24 8 28 15 C 30 19 28 23 24 23"
            stroke="#1a1612"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M 11 41 L 17 38 M 11 32 L 17 29 M 11 23 L 17 20"
            stroke="#ffffff"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* 5. Rugby / sports play doodle near Card 5 */}
      <div
        className="hero-doodle doodle-ball-wrap"
        style={{
          transform: `translate3d(${mousePos.x * -16}px, ${mousePos.y * -16}px, 0) rotate(-12deg)`,
        }}
        aria-hidden="true"
      >
        <svg width="84" height="64" viewBox="0 0 84 64" fill="none">
          <path
            d="M 12 32 C 24 10, 62 10, 72 32 C 62 54, 24 54, 12 32 Z"
            stroke="#1a1612"
            strokeWidth="2.4"
          />
          <path d="M 26 20 L 58 44" stroke="#1a1612" strokeWidth="2.2" />
          <path
            d="M 34 24 L 31 28 M 40 28 L 37 32 M 46 32 L 43 36 M 52 36 L 49 40"
            stroke="#1a1612"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Handwritten Casual Notes */}
      <div
        className="hero-handwritten-note note-left"
        style={{
          transform: `translate3d(${mousePos.x * 24}px, ${mousePos.y * 24}px, 0) rotate(-2deg)`,
        }}
        aria-hidden="true"
      >
        call 911,<br />
        but not for me.
      </div>

      <div
        className="hero-handwritten-note note-bottom"
        style={{
          transform: `translate3d(${mousePos.x * 15}px, ${mousePos.y * 15}px, 0) rotate(1.5deg)`,
        }}
        aria-hidden="true"
      >
        already smells like<br />
        chai &amp; conversations
      </div>

      {/* Editorial Graphic Brand Stamp (Bottom Left, matching BOOKS & MOODS) */}
      <div
        className="hero-board-brand-stamp"
        style={{
          transform: `translate3d(${mousePos.x * 12}px, ${mousePos.y * 12}px, 0)`,
        }}
        aria-hidden="true"
      >
        <div className="board-brand-title">
          <span>MEHFIL</span>
          <span className="brand-star">✳</span>
        </div>
        <div className="board-brand-sub">DESIGNING STORIES</div>
      </div>

      {/* Moodboard Connecting Threads (Violet String Map Overlay) */}
      <svg
        className="hero-moodboard-threads"
        viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
        aria-hidden="true"
      >
        <defs>
          <filter id="purpleStringShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="1" dy="3" stdDeviation="2.5" floodColor="#1a1612" floodOpacity="0.28" />
          </filter>
        </defs>
        {stringConnections.map(([fromId, toId], idx) => {
          const p1 = pinPositions[fromId];
          const p2 = pinPositions[toId];
          if (!p1 || !p2) return null;

          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          // Subtle physical drape / catenary sag
          const sag = Math.min(34, Math.max(12, dist * 0.055));
          const pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${midX.toFixed(1)} ${(midY + sag).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
          const isHighlighted = activeCard === fromId || activeCard === toId;

          return (
            <path
              key={`thread-${idx}`}
              d={pathD}
              className={`moodboard-string-violet ${isHighlighted ? "is-highlighted" : ""}`}
              filter="url(#purpleStringShadow)"
            />
          );
        })}
      </svg>

      {/* Standalone Bottom Anchor Pushpin */}
      <div
        className="hero-anchor-pin-node"
        style={{
          position: "absolute",
          left: pinPositions["anchor-pin"] ? `${pinPositions["anchor-pin"].x - 13}px` : "33%",
          top: pinPositions["anchor-pin"] ? `${pinPositions["anchor-pin"].y - 12}px` : "84%",
          zIndex: 15,
          pointerEvents: "none",
        }}
        aria-hidden="true"
      >
        <VioletPushPin />
      </div>

      {/* Desktop Floating Polaroid Scatter Cards */}
      <div className="hero-scatter-stage" aria-hidden="true">
        {polaroidCards.map((card) => {
          const isFocused = activeCard === card.id;
          const shiftX = mousePos.x * card.depth * 30;
          const shiftY = mousePos.y * card.depth * 30;
          const rot = card.rotation + mousePos.x * 2.8;

          return (
            <div
              key={card.id}
              className={`hero-polaroid-card ${isFocused ? "is-focused" : ""}`}
              style={{
                top: card.coords.top,
                left: card.coords.left,
                width: card.coords.width,
                transform: `translate3d(${shiftX}px, ${shiftY}px, 0) rotate(${rot}deg)${
                  isFocused ? " translateY(-10px) scale(1.06)" : ""
                }`,
              }}
              onMouseEnter={() => setActiveCard(card.id)}
              onMouseLeave={() => setActiveCard(null)}
              onClick={() => onSelectCategory && onSelectCategory(card.category)}
              title={`Browse ${card.category}`}
            >
              {/* Violet Pushpin pinned onto card side border */}
              <div
                className={`polaroid-pin-anchor pin-${card.pinSide}`}
                style={{ top: `${card.pinPercentY * 100}%` }}
              >
                <VioletPushPin />
              </div>

              {/* White Polaroid Photographic Frame with Wide Bottom Chin */}
              <div className="polaroid-inner-frame">
                <div className="polaroid-photo-box">
                  <img
                    src={card.image}
                    alt={card.title}
                    loading="eager"
                    decoding="async"
                  />
                </div>
                <div className="polaroid-chin">
                  <span className="chin-date">{card.date}</span>
                  <span className="chin-caption">— {card.caption}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Central Typographic Lockup */}
      <div className="hero-center-lockup">
        <h2 className="hero-editorial-title">
          Find Gatherings<br />Wherever You Are
        </h2>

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

      {/* Mobile/Tablet Responsive Mosaic with Polaroids */}
      <div className="hero-mobile-mosaic hero-mobile-strip" aria-label="Featured gathering previews">
        <div className="hero-mobile-track">
          {polaroidCards.map((card) => (
            <button
              key={`mob-${card.id}`}
              type="button"
              className="hero-mobile-polaroid"
              onClick={() => onSelectCategory && onSelectCategory(card.category)}
            >
              <div className="mobile-pin-wrap">
                <VioletPushPin />
              </div>
              <div className="polaroid-inner-frame">
                <div className="polaroid-photo-box">
                  <img src={card.image} alt={card.title} loading="lazy" />
                </div>
                <div className="polaroid-chin">
                  <span className="chin-date">{card.date}</span>
                  <span className="chin-caption">{card.caption}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
