"use client";

import React, { useState, useEffect } from "react";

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
  },
];

export default function HeroSection({
  city,
  onSelectCategory,
  onExploreClick,
}: HeroSectionProps) {
  const [activeCard, setActiveCard] = useState<string | null>(null);

  return (
    <section className="hero-scatter-container" aria-label="Mehfil Hero">
      {/* Desktop Floating Scatter Cards */}
      <div className="hero-scatter-stage" aria-hidden="true">
        {scatterCards.map((card) => (
          <div
            key={card.id}
            className={`hero-floating-card ${card.ratio} ${card.driftClass} ${
              activeCard === card.id ? "is-focused" : ""
            }`}
            style={{
              top: card.coords.top,
              left: card.coords.left,
              width: card.coords.width,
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
        ))}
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

