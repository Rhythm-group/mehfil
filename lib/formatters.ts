export function dateLabel(date: string): string {
  return new Date(date + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function timeLabel(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h >= 12 ? "pm" : "am"}`;
}

/** Ends a sentence with a full stop unless it already has one, e.g. after "Mira K." */
export function withStop(text: string) {
  return /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
}

/** A moment as "Sat, 28 Dec, 6:30 pm" in India time, e.g. a payment deadline. */
export function momentLabel(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).replace(":00", "").toLowerCase();
  return `${day}, ${time}`;
}

/** The two parts of a date block: { weekday: "Sun", day: "3" }. */
export function dayBlock(date: string) {
  const d = new Date(date + "T12:00:00+05:30");
  const part = (options: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-IN", { ...options, timeZone: "Asia/Kolkata" });
  return { weekday: part({ weekday: "short" }), day: part({ day: "numeric" }) };
}

/** An Indian mobile number as people write it: +91 98765 43210. */
export function phoneLabel(phone: string) {
  return phone.replace(/^\+?91(\d{5})(\d{5})$/, "+91 $1 $2");
}

/** Rupees as people write them: ₹1,200 or ₹409.44. */
export function rupees(amount: number) {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
