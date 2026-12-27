"use client";

import { useEffect, useState } from "react";
import { takeGoodbye } from "@/components/live/goodbye";

/** "Signed out." and the like, for someone who has just left the app. */
export default function Goodbye() {
  const [message, setMessage] = useState("");
  useEffect(() => { const left = takeGoodbye(); if (left) setMessage(left); }, []);
  return <div role="status">{message && <p className="land-goodbye mf-wrap">{message}</p>}</div>;
}
