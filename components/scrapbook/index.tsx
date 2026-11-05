"use client";

import React from "react";

// 1. Purple Pushpin (Glossy 3D Violet Bead with needle)
export function PurplePin({
  className = "",
  size = 26,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <div className={`purple-pin ${className}`} aria-hidden="true">
      <svg
        width={size}
        height={Math.round(size * 1.15)}
        viewBox="0 0 26 30"
        fill="none"
        className="purple-pin-svg"
      >
        <defs>
          <radialGradient
            id="purpleBeadGradGlobal"
            cx="35%"
            cy="32%"
            r="65%"
            fx="35%"
            fy="32%"
          >
            <stop offset="0%" stopColor="#d8b4fe" />
            <stop offset="25%" stopColor="#a855f7" />
            <stop offset="65%" stopColor="#8b3dde" />
            <stop offset="90%" stopColor="#7130c4" />
            <stop offset="100%" stopColor="#3b0764" />
          </radialGradient>
        </defs>
        <ellipse cx="14" cy="26" rx="6" ry="2.4" fill="rgba(26, 22, 18, 0.28)" />
        <path d="M13 14 L13 25" stroke="#374151" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="13" cy="12" r="8" fill="url(#purpleBeadGradGlobal)" />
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

// 2. Washi Tape (Muted Sage Green Masking Tape with torn edges)
export function WashiTape({
  className = "",
  color = "#c0d4bb",
  width = 110,
}: {
  className?: string;
  color?: string;
  width?: number;
}) {
  return (
    <div className={`washi-tape-strip ${className}`} aria-hidden="true">
      <svg
        width={width}
        height={Math.round(width * 0.45)}
        viewBox="0 0 120 54"
        fill="none"
      >
        <path
          d="M 6 4 
             L 114 2 
             L 117 9 L 113 16 L 118 23 L 112 30 L 116 37 L 111 44 L 115 50 L 110 54
             L 5 52 
             L 8 46 L 3 39 L 7 32 L 2 25 L 6 18 L 1 11 Z"
          fill={color}
          fillOpacity="0.84"
        />
        <path
          d="M 12 11 L 106 9 M 15 25 L 104 23 M 10 39 L 106 37"
          stroke="#9db996"
          strokeWidth="0.8"
          strokeDasharray="4 6"
          strokeOpacity="0.45"
        />
      </svg>
    </div>
  );
}

// 3. Hand-Drawn Ink Heart
export function DoodleHeart({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`doodle-heart ${className}`}
      width="44"
      height="36"
      viewBox="0 0 44 36"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 14 18 C 14 18 6 12 6 7 C 6 4 9 2 12 2 C 15 2 17 4 18 6 C 19 4 21 2 24 2 C 27 2 30 4 30 7 C 30 12 22 18 22 18 L 18 22 Z"
        fill="#171514"
        transform="rotate(-12 18 12)"
      />
    </svg>
  );
}

// 4. Hand-Drawn Ink Star
export function DoodleStar({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`doodle-star ${className}`}
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 14 3 L 17 10 L 25 11 L 19 16 L 21 24 L 14 20 L 7 24 L 9 16 L 3 11 L 11 10 Z"
        fill="#171514"
      />
    </svg>
  );
}

// 5. Hand-Drawn Scribble / Spiral
export function DoodleScribble({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`doodle-scribble ${className}`}
      width="78"
      height="68"
      viewBox="0 0 78 68"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 10 46 C 16 18, 30 14, 32 30 C 34 44, 22 48, 18 40 C 12 28, 24 14, 42 18 C 56 22, 50 42, 40 44 C 30 46, 36 26, 52 20 C 64 14, 72 30, 64 42 C 56 54, 44 54, 50 40"
        stroke="#171514"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

// 6. Hand-Drawn Arrow
export function DoodleArrow({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`doodle-arrow ${className}`}
      width="48"
      height="32"
      viewBox="0 0 48 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 6 18 Q 24 6 40 14"
        stroke="#171514"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M 32 8 L 42 14 L 34 22"
        stroke="#171514"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

// 7. Handwritten Note Component
export function HandwrittenNote({
  children,
  className = "",
  rotation = 0,
}: {
  children: React.ReactNode;
  className?: string;
  rotation?: number;
}) {
  return (
    <div
      className={`handwritten-note ${className}`}
      style={{
        transform: `rotate(${rotation}deg)`,
      }}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}

// 8. Polaroid Card Component (Authentic photographic print frame)
export interface PolaroidProps {
  image: string;
  title: string;
  date?: string;
  caption?: string;
  rotation?: number;
  pinSide?: "left" | "right" | "top";
  className?: string;
  onClick?: () => void;
}

export function PolaroidCard({
  image,
  title,
  date,
  caption,
  rotation = 0,
  pinSide,
  className = "",
  onClick,
}: PolaroidProps) {
  return (
    <figure
      className={`polaroid-print ${className}`}
      style={{
        transform: `rotate(${rotation}deg)`,
      }}
      onClick={onClick}
    >
      {pinSide && (
        <div className={`polaroid-pin-node pin-${pinSide}`}>
          <PurplePin size={22} />
        </div>
      )}
      <div className="polaroid-photo-frame">
        <img src={image} alt={title} loading="lazy" />
      </div>
      {(date || caption) && (
        <figcaption className="polaroid-chin-caption">
          {date && <span className="chin-date-text">{date}</span>}
          {caption && <span className="chin-category-text">— {caption}</span>}
        </figcaption>
      )}
    </figure>
  );
}
