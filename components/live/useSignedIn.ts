"use client";

import { useEffect, useState } from "react";

/** Whether this browser holds a sign-in. A quick look for pages that don't load the app; it only picks which links to show. */
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    try { setSignedIn(Object.keys(window.localStorage).some((key) => /^sb-.+-auth-token$/.test(key))); } catch { /* Storage blocked. */ }
  }, []);
  return signedIn;
}
