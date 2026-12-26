"use client";

import { useEffect, useState } from "react";

const footerLinks = [
  ["/legal/guidelines/", "Community guidelines"],
  ["/legal/host-rules/", "Host rules"],
  ["/legal/terms/", "Terms"],
  ["/legal/privacy/", "Privacy"],
  ["/legal/cookies/", "Cookies"],
  ["/grievance/", "Report a concern"],
  ["/credits/", "Photo credits"],
] as const;

export function SiteFooter() {
  return <footer className="live-footer"><span>Mehfil</span><nav aria-label="Policies">{footerLinks.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav></footer>;
}

/** The name with its marigold, the flower at every Indian get-together. */
export function Wordmark() {
  return <span className="wordmark">
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="#e4641f">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <ellipse key={a} cx="12" cy="5.5" rx="3.4" ry="5" transform={`rotate(${a} 12 12)`} />)}<circle cx="12" cy="12" r="3.2" fill="#1f1b16" /></svg>mehfil
  </span>;
}

export function ThemeIcon({ theme }: { theme: "light" | "dark" }) {
  return theme === "dark"
    ? <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
    : <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>;
}

export function useLiveTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const saved = window.localStorage.getItem("mehfil-theme");
    setTheme(saved === "dark" || saved === "light" ? saved
      : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem("mehfil-theme", next);
  };
  return [theme, toggle] as const;
}

/** Header, footer and theme for pages that live outside the main app (legal pages, report form). */
export default function SiteChrome({ children }: { children: React.ReactNode }) {
  const [theme, toggle] = useLiveTheme();
  return (
    <div className="live-shell" data-theme={theme}>
      <header className="live-header">
        <a className="wordmark" href="/events/">mehfil<span className="flower-glyph">✳</span></a>
        <nav aria-label="Main navigation">
          <a href="/events/">Discover</a>
          <a href="/my-gatherings/">My gatherings</a>
          <a href="/host/">Host</a>
          <a href="/signin/">Account</a>
        </nav>
        <button className="live-theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={toggle}><ThemeIcon theme={theme} /></button>
      </header>
      <main className="live-app">{children}</main>
      <SiteFooter />
    </div>
  );
}
