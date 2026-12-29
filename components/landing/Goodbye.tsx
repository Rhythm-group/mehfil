"use client";

import { useEffect, useState } from "react";
import Notice from "@/components/live/Notice";
import { takeGoodbye } from "@/components/live/goodbye";

/** "Signed out." and the like, for someone who has just left the app. */
export default function Goodbye() {
  const [message, setMessage] = useState("");
  useEffect(() => { const left = takeGoodbye(); if (left) setMessage(left); }, []);
  return message ? <Notice notice={{ id: 1, text: message, tone: "info" }} onClose={() => setMessage("")} /> : null;
}
