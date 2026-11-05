"use client";

import React, { useEffect, useState, useRef } from "react";

export default function LandingPageSpotlight() {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);
  const targetPos = useRef<{ x: number; y: number } | null>(null);
  const currentPos = useRef<{ x: number; y: number } | null>(null);
  const animFrameId = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    const handlePointerMove = (e: MouseEvent | PointerEvent) => {
      targetPos.current = { x: e.clientX, y: e.clientY };
      if (!currentPos.current) {
        currentPos.current = { x: e.clientX, y: e.clientY };
        setCoords({ x: e.clientX, y: e.clientY });
      }
    };

    const handleMouseLeave = () => {
      targetPos.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handleMouseLeave);

    const animate = () => {
      if (!active) return;

      if (targetPos.current && currentPos.current) {
        const dx = targetPos.current.x - currentPos.current.x;
        const dy = targetPos.current.y - currentPos.current.y;

        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          currentPos.current.x += dx * 0.12;
          currentPos.current.y += dy * 0.12;
          setCoords({
            x: Math.round(currentPos.current.x),
            y: Math.round(currentPos.current.y),
          });
        }
      } else if (!targetPos.current && currentPos.current) {
        setCoords(null);
        currentPos.current = null;
      }

      animFrameId.current = requestAnimationFrame(animate);
    };

    animFrameId.current = requestAnimationFrame(animate);

    return () => {
      active = false;
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
    };
  }, []);

  return (
    <div
      className={`landing-page-spotlight ${coords ? "is-active" : "is-idle"}`}
      style={{
        background: coords
          ? `radial-gradient(1100px circle at ${coords.x}px ${coords.y}px, rgba(246, 235, 214, 0.78) 0%, rgba(250, 247, 242, 0.28) 45%, transparent 75%)`
          : `radial-gradient(1000px circle at 50vw 35vh, rgba(246, 235, 214, 0.45) 0%, rgba(250, 247, 242, 0.18) 45%, transparent 75%)`,
      }}
      aria-hidden="true"
    />
  );
}

