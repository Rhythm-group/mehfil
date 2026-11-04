"use client";
import { useEffect } from "react";
export default function OpenGathering({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <a className="primary" href={href}>
      Open gathering ↗
    </a>
  );
}
