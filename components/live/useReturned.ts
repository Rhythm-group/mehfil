import { useEffect, useRef } from "react";

/**
 * Runs when someone presses Back from a site we sent them to (DigiLocker, Razorpay). The browser may bring
 * the page back exactly as it was, with its button still saying "Opening…".
 */
export function useReturned(reset: () => void) {
  const latest = useRef(reset);
  latest.current = reset;
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) latest.current(); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}
