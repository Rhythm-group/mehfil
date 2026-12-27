"use client";

import { useEffect, useState } from "react";
import SiteFooter from "@/components/ui/SiteFooter";
import Wordmark from "@/components/ui/Wordmark";
import { Icon } from "./Art";
import { useSignedIn } from "./useSignedIn";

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
  const signedIn = useSignedIn();
  return (
    <div className="live-shell" data-theme={theme}>
      <header className="live-header">
        <a className="live-home" href="/"><Wordmark /></a>
        {signedIn && <nav aria-label="Main navigation">
          <a href="/events/"><Icon name="search" size={22} /><span>Discover</span></a>
          <a href="/my-gatherings/"><Icon name="ticket" size={22} /><span>My gatherings</span></a>
          <a href="/host/"><Icon name="plus" size={22} /><span>Host</span></a>
          <a href="/signin/"><Icon name="user" size={22} /><span>Account</span></a>
        </nav>}
        <div className="live-header-tools">
          {!signedIn && <a className="live-signin" href="/signin/">Sign in</a>}
          <button className="live-theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={toggle}><ThemeIcon theme={theme} /></button>
        </div>
      </header>
      <main className="live-app">{children}</main>
      <SiteFooter />
    </div>
  );
}
