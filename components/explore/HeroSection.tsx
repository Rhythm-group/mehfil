"use client";

import React, { useState, useEffect, useRef } from "react";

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
}

const scatterCards: ScatterCard[] = [
  {
    id: "card-chai",
    title: "Chai Gathering",
    caption: "KULLAD CHAI",
    category: "All gatherings",
    image: "/images/pune-chai.webp",
    ratio: "portrait",
    coords: { top: "6%", left: "5%", width: "135px" },
    driftClass: "drift-1",
    depth: 1.25,
    rotation: -2,
  },
  {
    id: "card-carrom",
    title: "Carrom Night",
    caption: "BOARD & STRIKER",
    category: "Board games",
    image: "/images/pune-carrom.webp",
    ratio: "square",
    coords: { top: "16%", left: "22%", width: "125px" },
    driftClass: "drift-2",
    depth: 0.8,
    rotation: 1.5,
  },
  {
    id: "card-walk",
    title: "Morning Garden Walk",
    caption: "SUNRISE TRAIL",
    category: "Outdoors",
    image: "/images/park.webp",
    ratio: "portrait",
    coords: { top: "54%", left: "3%", width: "130px" },
    driftClass: "drift-3",
    depth: 1.5,
    rotation: -3,
  },
  {
    id: "card-vinyl",
    title: "Vinyl Listening",
    caption: "33 RPM SESSIONS",
    category: "Music",
    image: "/images/vinyl.webp",
    ratio: "portrait",
    coords: { top: "3%", left: "53%", width: "135px" },
    driftClass: "drift-1",
    depth: 0.7,
    rotation: 2,
  },
  {
    id: "card-music",
    title: "Acoustic Roof",
    caption: "ROOFTOP STRUMS",
    category: "Music",
    image: "/images/pune-music.webp",
    ratio: "landscape",
    coords: { top: "6%", left: "77%", width: "155px" },
    driftClass: "drift-2",
    depth: 1.4,
    rotation: -1.5,
  },
  {
    id: "card-chess",
    title: "Chess on Deck",
    caption: "ENDGAME TACTICS",
    category: "Chess",
    image: "/images/pune-chess.webp",
    ratio: "portrait",
    coords: { top: "38%", left: "86%", width: "130px" },
    driftClass: "drift-3",
    depth: 1.0,
    rotation: 2.5,
  },
  {
    id: "card-board",
    title: "Board Game Table",
    caption: "CATAN & CHAI",
    category: "Board games",
    image: "/images/board-games.webp",
    ratio: "landscape",
    coords: { top: "75%", left: "30%", width: "150px" },
    driftClass: "drift-2",
    depth: 1.3,
    rotation: -2,
  },
  {
    id: "card-sports",
    title: "Weekend Badminton",
    caption: "SHUTTLE & SMASH",
    category: "Sports",
    image: "/images/pune-badminton.webp",
    ratio: "square",
    coords: { top: "74%", left: "57%", width: "135px" },
    driftClass: "drift-1",
    depth: 0.9,
    rotation: 1,
  },
  {
    id: "card-coding",
    title: "Silent Study & Code",
    caption: "CO-WORK SATURDAYS",
    category: "Study & coding",
    image: "/images/pune-coding.webp",
    ratio: "portrait",
    coords: { top: "66%", left: "81%", width: "130px" },
    driftClass: "drift-3",
    depth: 1.6,
    rotation: -2.5,
  },
];

export default function HeroSection({
  city,
  onSelectCategory,
  onExploreClick,
}: HeroSectionProps) {
  const [activeCard, setActiveCard] = useState<string | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  // Smooth cursor tracking with lerp interpolation
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafId = useRef<number | null>(null);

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
    const normX = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 to 0.5
    const normY = (e.clientY - rect.top) / rect.height - 0.5; // -0.5 to 0.5
    targetPos.current = {
      x: Math.max(-0.5, Math.min(0.5, normX)),
      y: Math.max(-0.5, Math.min(0.5, normY)),
    };
  };

  const handleMouseLeave = () => {
    targetPos.current = { x: 0, y: 0 };
  };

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
          transform: `translate3d(${mousePos.x * -48}px, ${mousePos.y * -48}px, 0)`,
        }}
        aria-hidden="true"
      />
      <div
        className="hero-interactive-grid"
        style={{
          transform: `translate3d(${mousePos.x * 24}px, ${mousePos.y * 24}px, 0)`,
        }}
        aria-hidden="true"
      />

      {/* Desktop Floating Scatter Cards with Depth-Based Parallax */}
      <div className="hero-scatter-stage" aria-hidden="true">
        {scatterCards.map((card) => {
          const isFocused = activeCard === card.id;
          const shiftX = mousePos.x * card.depth * 34;
          const shiftY = mousePos.y * card.depth * 34;
          const rot = card.rotation + mousePos.x * 3.5;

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

      {/* Mobile/Tablet Responsive Mosaic */}
      <div className="hero-mobile-mosaic hero-mobile-strip" aria-label="Featured gathering previews">
        <div className="hero-mobile-track">
          {scatterCards.map((card) => (
            <button
              key={`mob-${card.id}`}
              type="button"
              className="hero-mobile-card"
              onClick={() => onSelectCategory && onSelectCategory(card.category)}
            >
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
