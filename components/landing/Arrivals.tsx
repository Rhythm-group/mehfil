"use client";

import { useEffect } from "react";

/**
 * Plays the arrival of anything marked `data-arrive` (see app/motion.css) when it scrolls into view.
 * Only what is still below the screen is set to wait, so without scripts everything simply shows.
 */
export default function Arrivals() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      target.setAttribute("data-arrive", "in");
      seen.unobserve(target);
    }), { threshold: .25 });
    document.querySelectorAll("[data-arrive]").forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      el.setAttribute("data-arrive", "wait");
      seen.observe(el);
    });
    return () => seen.disconnect();
  }, []);
  return null;
}
