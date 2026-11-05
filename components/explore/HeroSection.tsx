"use client";

import React, { useState, useEffect, useRef } from "react";

export interface HeroSectionProps {
  city: string;
  onSelectCategory?: (category: string) => void;
  onExploreClick?: () => void;
}

export interface ScatterPhoto {
  id: string;
  title: string;
  category: string;
  image: string;
  coords: {
    top: string;
    left: string;
    width: string;
    height: string;
  };
  depth: number;
  caption?: string;
  captionPosition?: "bottom" | "right";
  cursiveNote?: string;
  cursiveTilt?: number;
}

const scatterPhotos: ScatterPhoto[] = [
  // --- TOP ROW SCATTER (clearing the navbar completely) ---
  {
    id: "photo-coding",
    title: "Co-Working Circle",
    category: "Co-working",
    image: "/images/pune-coding.webp",
    coords: { top: "11%", left: "3%", width: "85px", height: "105px" },
    depth: 0.08,
  },
  {
    id: "photo-board",
    title: "Board Games & Catan",
    category: "Board games",
    image: "/images/board-games.webp",
    coords: { top: "12%", left: "22%", width: "95px", height: "115px" },
    depth: 0.11,
  },
  {
    id: "photo-badminton",
    title: "Badminton Morning",
    category: "Sports",
    image: "/images/pune-badminton.webp",
    coords: { top: "11%", left: "65%", width: "100px", height: "125px" },
    depth: 0.12,
  },
  {
    id: "photo-vinyl",
    title: "Vinyl Listening Room",
    category: "Music",
    image: "/images/vinyl.webp",
    coords: { top: "11%", left: "88%", width: "100px", height: "100px" },
    depth: 0.09,
  },

  // --- LEFT COLUMN SCATTER ---
  {
    id: "photo-chai",
    title: "Chai & Conversations",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    coords: { top: "20%", left: "9%", width: "135px", height: "175px" },
    depth: 0.16,
    caption: "— KULLAD CHAI",
  },
  {
    id: "photo-carrom",
    title: "Carrom Championship",
    category: "Board games",
    image: "/images/pune-carrom.webp",
    coords: { top: "48%", left: "5%", width: "110px", height: "110px" },
    depth: 0.13,
    cursiveNote: "call 911,\nbut not for me.",
    cursiveTilt: -2,
  },
  {
    id: "photo-walk",
    title: "Heritage Walk",
    category: "Outdoor",
    image: "/images/pune-walk.webp",
    coords: { top: "71%", left: "8%", width: "120px", height: "155px" },
    depth: 0.14,
    cursiveNote: "offline is where\nthe stories happen",
    cursiveTilt: 1.5,
  },
  {
    id: "photo-stamp-chai",
    title: "Chai Gathering",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    coords: { top: "45%", left: "18%", width: "55px", height: "55px" },
    depth: 0.07,
  },

  // --- RIGHT COLUMN SCATTER ---
  {
    id: "photo-music",
    title: "Acoustic Rooftop",
    category: "Music",
    image: "/images/pune-music.webp",
    coords: { top: "19%", left: "74%", width: "135px", height: "175px" },
    depth: 0.16,
    cursiveNote: "strangers at 6,\nfriends by 8 ☕",
    cursiveTilt: -2,
  },
  {
    id: "photo-chess",
    title: "Chess on Deck",
    category: "Chess",
    image: "/images/pune-chess.webp",
    coords: { top: "46%", left: "80%", width: "115px", height: "140px" },
    depth: 0.13,
    caption: "— ENDGAME TACTICS",
  },
  {
    id: "photo-edge-face",
    title: "Listening Circle",
    category: "Music",
    image: "/images/pune-music.webp",
    coords: { top: "34%", left: "93%", width: "80px", height: "105px" },
    depth: 0.08,
  },
  {
    id: "photo-outdoor",
    title: "Park Gathering",
    category: "Outdoor",
    image: "/images/park.webp",
    coords: { top: "66%", left: "76%", width: "130px", height: "165px" },
    depth: 0.15,
  },

  // --- BOTTOM ROW SCATTER ---
  {
    id: "photo-bot-tea",
    title: "Tea & Stories",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    coords: { top: "74%", left: "34%", width: "110px", height: "110px" },
    depth: 0.10,
    cursiveNote: "already smells like\nchai & conversations",
    cursiveTilt: 1.5,
  },
  {
    id: "photo-bot-games",
    title: "Board Game Night",
    category: "Board games",
    image: "/images/board-games.webp",
    coords: { top: "75%", left: "57%", width: "115px", height: "95px" },
    depth: 0.11,
  },
];

function TerracottaSquiggle() {
  return (
    <div className="hero-squiggle-wrap" aria-hidden="true">
      <svg
        width="64"
        height="32"
        viewBox="0 0 64 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M 6 22 C 14 6, 26 4, 34 14 C 40 22, 26 28, 18 20 C 14 14, 28 6, 44 14 C 52 18, 58 22, 60 18"
          stroke="#b85d3b"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ThreadKnotConnection({
  mouseOffset,
}: {
  mouseOffset?: { x: number; y: number };
}) {
  const [isTightening, setIsTightening] = useState(false);
  const [tieCount, setTieCount] = useState(0);

  const handleRetie = () => {
    setIsTightening(true);
    setTieCount((prev) => prev + 1);
    setTimeout(() => {
      setIsTightening(false);
    }, 900);
  };

  const knotScale = 1 + Math.abs(mouseOffset?.x || 0) * 0.06;
  const knotRotate = (mouseOffset?.x || 0) * 4;

  return (
    <div
      className={`hero-figure8-knot-wrap ${isTightening ? "is-retightening" : ""}`}
      onClick={handleRetie}
      title="Click to pull the knot snug — bringing people together"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleRetie();
        }
      }}
      aria-label="Figure-eight thread knot animation symbolizing connection"
    >
      <div
        className="hero-knot-tighten-box"
        style={{
          transform: `scale(${knotScale}) rotate(${knotRotate.toFixed(1)}deg)`,
          transition: "transform 0.12s ease-out",
        }}
      >
        <svg
          key={`figure8-knot-${tieCount}`}
          className="hero-figure8-svg"
          width="400"
          height="80"
          viewBox="0 0 400 80"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <filter id="figure8Shadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#2a1c12" floodOpacity="0.14" />
            </filter>
            <linearGradient id="terracottaStrandGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#b85d3b" stopOpacity="0.25" />
              <stop offset="25%" stopColor="#b85d3b" stopOpacity="1" />
              <stop offset="70%" stopColor="#c28b52" stopOpacity="1" />
              <stop offset="100%" stopColor="#c28b52" stopOpacity="1" />
            </linearGradient>
            <linearGradient id="violetStrandGrad" x1="100%" y1="0%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.25" />
              <stop offset="25%" stopColor="#7c3aed" stopOpacity="1" />
              <stop offset="70%" stopColor="#c28b52" stopOpacity="1" />
              <stop offset="100%" stopColor="#c28b52" stopOpacity="1" />
            </linearGradient>
          </defs>

          <g filter="url(#figure8Shadow)">
            {/* Left Thread (Warm Terracotta to Amber) — Strangers approaching from left */}
            <path
              className="hero-strand-left"
              d="M 15 40 L 140 40 C 144 22, 160 18, 174 18 C 186 18, 194 28, 200 40 C 206 52, 218 62, 236 62 C 256 62, 268 52, 268 40 C 268 28, 256 18, 236 18 C 218 18, 206 28, 200 40"
              stroke="url(#terracottaStrandGrad)"
              strokeWidth="3.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Right Thread (Royal Violet to Amber) — Strangers approaching from right */}
            <path
              className="hero-strand-right"
              d="M 385 40 L 260 40 C 256 58, 240 62, 226 62 C 214 62, 206 52, 200 40 C 194 28, 182 18, 164 18 C 144 18, 132 28, 132 40 C 132 52, 144 62, 164 62 C 182 62, 194 52, 200 40"
              stroke="url(#violetStrandGrad)"
              strokeWidth="3.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Over-crossing strand segment layered with background mask for 3D knot depth */}
            <path
              d="M 184 26 C 192 34, 198 42, 210 52"
              stroke="#faf7f2"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <path
              className="hero-strand-over"
              d="M 184 26 C 192 34, 198 42, 210 52"
              stroke="url(#terracottaStrandGrad)"
              strokeWidth="3.6"
              strokeLinecap="round"
            />

            {/* Center Connection Star that blossoms as the figure-eight knot locks */}
            <g className="hero-knot-star">
              <circle cx="200" cy="40" r="4" fill="#b85d3b" />
              <circle cx="200" cy="40" r="1.8" fill="#faf7f2" />
            </g>
          </g>
        </svg>
      </div>

      <span className="hero-knot-caption">
        two strangers, one shared table ✳
      </span>
    </div>
  );
}

export default function HeroSection({
  city,
  onSelectCategory,
  onExploreClick,
}: HeroSectionProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const targetOffset = useRef({ x: 0, y: 0 });
  const currentOffset = useRef({ x: 0, y: 0 });
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const animFrameId = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    const animate = () => {
      if (!active) return;
      // Damping factor: 0.09 for smooth, fluid inertia without lagging
      const dx = targetOffset.current.x - currentOffset.current.x;
      const dy = targetOffset.current.y - currentOffset.current.y;

      if (Math.abs(dx) > 0.0002 || Math.abs(dy) > 0.0002) {
        currentOffset.current.x += dx * 0.09;
        currentOffset.current.y += dy * 0.09;
        setMouseOffset({
          x: currentOffset.current.x,
          y: currentOffset.current.y,
        });
      }

      animFrameId.current = requestAnimationFrame(animate);
    };

    animFrameId.current = requestAnimationFrame(animate);

    return () => {
      active = false;
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = (e.clientX - rect.left) / rect.width;
    const rawY = (e.clientY - rect.top) / rect.height;
    targetOffset.current = {
      x: rawX - 0.5,
      y: rawY - 0.5,
    };
    setCursorPos({
      x: Math.round(rawX * 100),
      y: Math.round(rawY * 100),
    });
  };

  const handleMouseLeave = () => {
    targetOffset.current = { x: 0, y: 0 };
    setCursorPos({ x: 50, y: 50 });
  };

  return (
    <section
      ref={containerRef}
      className="hero-editorial-scatter"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      aria-label="Mehfil Hero"
    >
      {/* Interactive Ambient Radial Paper Glow following mouse */}
      <div
        className="hero-ambient-glow"
        style={{
          background: `radial-gradient(1100px circle at ${cursorPos.x}% ${cursorPos.y}%, rgba(246, 235, 214, 0.72) 0%, rgba(250, 247, 242, 0.3) 50%, transparent 80%)`,
        }}
        aria-hidden="true"
      />

      {/* Desktop Photo Constellation Scatter Stage */}
      <div className="hero-scatter-constellation" aria-hidden="true">
        {/* Sketched Ink Doodles */}
        {/* 1. Spiral cord above Card 1 */}
        <div
          className="hero-doodle doodle-spiral-wrap"
          style={{
            transform: `translate3d(${(mouseOffset.x * 42).toFixed(1)}px, ${(mouseOffset.y * 36).toFixed(1)}px, 0) rotate(${(mouseOffset.x * 8).toFixed(1)}deg)`,
          }}
        >
          <svg width="86" height="80" viewBox="0 0 86 80" fill="none">
            <path
              d="M 12 55 C 18 22, 34 18, 36 36 C 38 52, 24 58, 20 48 C 14 34, 28 16, 48 22 C 64 28, 56 52, 44 54 C 32 56, 40 32, 60 24 C 74 16, 82 36, 72 52 C 62 66, 48 66, 56 48 C 64 30, 80 32, 84 46"
              stroke="#1a1612"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* 2. Floating hearts above Rooftop Music Card */}
        <div
          className="hero-doodle doodle-hearts-wrap"
          style={{
            transform: `translate3d(${(-mouseOffset.x * 48).toFixed(1)}px, ${(-mouseOffset.y * 38).toFixed(1)}px, 0) rotate(${(-mouseOffset.x * 10).toFixed(1)}deg)`,
          }}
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

        {/* 3. Sketched orbit rings behind Carrom Card */}
        <div
          className="hero-doodle doodle-orbits-wrap"
          style={{
            transform: `translate3d(${(mouseOffset.x * 32).toFixed(1)}px, ${(mouseOffset.y * 26).toFixed(1)}px, 0) rotate(${(mouseOffset.x * 4).toFixed(1)}deg)`,
          }}
        >
          <svg width="180" height="110" viewBox="0 0 180 110" fill="none">
            <ellipse
              cx="90"
              cy="55"
              rx="80"
              ry="38"
              stroke="#1a1612"
              strokeWidth="1.2"
              transform="rotate(-18 90 55)"
              opacity="0.65"
            />
            <ellipse
              cx="90"
              cy="55"
              rx="74"
              ry="32"
              stroke="#1a1612"
              strokeWidth="1.0"
              strokeDasharray="5 3"
              transform="rotate(-14 90 55)"
              opacity="0.4"
            />
          </svg>
        </div>

        {/* 4. Sketched play ball doodle at right edge */}
        <div
          className="hero-doodle doodle-ball-wrap"
          style={{
            transform: `translate3d(${(-mouseOffset.x * 54).toFixed(1)}px, ${(-mouseOffset.y * 44).toFixed(1)}px, 0) rotate(-12deg)`,
          }}
        >
          <svg width="76" height="58" viewBox="0 0 76 58" fill="none">
            <path
              d="M 10 29 C 22 9, 56 9, 66 29 C 56 49, 22 49, 10 29 Z"
              stroke="#1a1612"
              strokeWidth="2.0"
            />
            <path d="M 23 18 L 52 40" stroke="#1a1612" strokeWidth="1.8" />
            <path
              d="M 30 22 L 27 26 M 36 26 L 33 30 M 42 30 L 39 34 M 48 34 L 45 38"
              stroke="#1a1612"
              strokeWidth="2.0"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* 5. Sketched hand-drawn starburst doodle at top right */}
        <div
          className="hero-doodle doodle-starburst-wrap"
          style={{
            transform: `translate3d(${(mouseOffset.x * 30).toFixed(1)}px, ${(mouseOffset.y * 24).toFixed(1)}px, 0) rotate(${(mouseOffset.x * 16).toFixed(1)}deg)`,
          }}
        >
          <svg width="44" height="44" viewBox="0 0 44 44" fill="none">
            <path
              d="M 22 4 V 40 M 4 22 H 40 M 9 9 L 35 35 M 35 9 L 9 35"
              stroke="#1a1612"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.4"
            />
          </svg>
        </div>

        {/* 6. Hand-drawn wavy thread arc */}
        <div
          className="hero-doodle doodle-wave-wrap"
          style={{
            transform: `translate3d(${(-mouseOffset.x * 36).toFixed(1)}px, ${(-mouseOffset.y * 26).toFixed(1)}px, 0)`,
          }}
        >
          <svg width="130" height="32" viewBox="0 0 130 32" fill="none">
            <path
              d="M 6 16 C 26 6, 46 26, 66 16 C 86 6, 106 26, 124 16"
              stroke="#b85d3b"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="4 4"
              opacity="0.5"
            />
          </svg>
        </div>

        {/* Constellation Photos with Contextual Cursive Handwritten Notes */}
        {scatterPhotos.map((photo) => {
          const shiftX = mouseOffset.x * photo.depth * 320;
          const shiftY = mouseOffset.y * photo.depth * 320;
          const tilt = shiftX * 0.08;

          return (
            <div
              key={photo.id}
              className="hero-photo-crop"
              style={{
                top: photo.coords.top,
                left: photo.coords.left,
                width: photo.coords.width,
                height: photo.coords.height,
                transform: `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`,
              }}
              onClick={() => onSelectCategory && onSelectCategory(photo.category)}
              title={`Explore ${photo.title} (${photo.category})`}
            >
              <div className="hero-photo-inner">
                <img
                  src={photo.image}
                  alt={photo.title}
                  loading="eager"
                  decoding="async"
                />
              </div>

              {photo.caption && (
                <span className="hero-floating-caption">{photo.caption}</span>
              )}

              {photo.cursiveNote && (
                <div
                  className="hero-photo-cursive"
                  style={{
                    transform: `translateX(-50%) rotate(${photo.cursiveTilt || 0}deg)`,
                  }}
                >
                  {photo.cursiveNote.split("\n").map((line, idx) => (
                    <span key={idx} className="cursive-line">
                      {line}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Central Typographic Lockup (Negative Space Caldera) */}
      <div
        className="hero-editorial-center"
        style={{
          transform: `translate3d(${(-mouseOffset.x * 16).toFixed(1)}px, ${(-mouseOffset.y * 12).toFixed(1)}px, 0)`,
        }}
      >
        <div className="hero-editorial-brand">
          <span className="hero-brand-text">mehfil</span>
          <span className="hero-brand-star">✳</span>
        </div>

        <div className="hero-headline-container">
          <h1 className="hero-editorial-headline">
            Find Gatherings<br />Wherever You Are
          </h1>
          <TerracottaSquiggle />
        </div>

        <p className="hero-editorial-tagline">
          &amp; GATHER IN GOOD COMPANY
        </p>

        {/* The Animated Thread Knot: Two paths meeting into a warm connection */}
        <ThreadKnotConnection mouseOffset={mouseOffset} />
      </div>

      {/* Mobile/Tablet Curated Editorial Strip */}
      <div className="hero-mobile-strip" aria-label="Featured gathering previews">
        <div className="hero-mobile-track">
          {scatterPhotos.slice(0, 6).map((photo) => (
            <button
              key={`mob-${photo.id}`}
              type="button"
              className="hero-mobile-card"
              onClick={() => onSelectCategory && onSelectCategory(photo.category)}
            >
              <div className="hero-mobile-img-box">
                <img src={photo.image} alt={photo.title} loading="lazy" />
              </div>
              <div className="hero-mobile-info">
                <span className="hero-mobile-title">{photo.title}</span>
                <span className="hero-mobile-cat">{photo.category} ↗</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
