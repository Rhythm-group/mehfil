/** Keeps a pasted "+91 98765 43210" or "098765…" to the ten national digits. */
export function nationalDigits(value: string) {
  const digits = value.replace(/\D/g, "");
  const trimmed = digits.length > 10 && digits.startsWith("91") ? digits.slice(2)
    : digits.length > 10 && digits.startsWith("0") ? digits.slice(1) : digits;
  return trimmed.slice(0, 10);
}

type Problem = { text: string; /** Seconds until another code may be sent. */ wait?: number };

const TOO_MANY = ["over_sms_send_rate_limit", "over_request_rate_limit"];
const NOT_SENDING = ["sms_send_failed", "phone_provider_disabled", "provider_disabled", "signup_disabled", "otp_disabled", "hook_timeout", "hook_timeout_after_retry"];

/** What to tell someone when the sign-in service refuses, instead of its own wording. */
export function signInProblem(error: unknown, step: "send" | "verify"): Problem {
  const { message = "", code = "", name = "", status } = (error || {}) as { message?: string; code?: string; name?: string; status?: number };
  // "For security purposes, you can only request this after 42 seconds."
  const wait = /after (\d+) seconds?/i.exec(message);
  if (wait) return { text: "We sent you a code a moment ago. Use that one, or wait to get another.", wait: Number(wait[1]) };
  if (TOO_MANY.includes(code) || status === 429) return { text: "That's a lot of tries. Wait a few minutes, then try again." };
  if (code === "user_banned") return { text: "This account is suspended. You can write to us through the grievance form." };
  if (name === "AuthRetryableFetchError" || name === "TypeError") return { text: "We couldn't connect. Check your internet and try again." };
  if (step === "verify" && (code === "otp_expired" || /expired|invalid/i.test(message))) return { text: "That code isn't right, or it has expired. Check it, or get a new one." };
  if (NOT_SENDING.includes(code) || /provider|not configured/i.test(message)) return { text: "We can't send codes right now. Try again in a little while." };
  return { text: step === "send" ? "We couldn't send the code. Check the number and try again." : "That didn't go through. Try again." };
}

/** A typed date of birth as YYYY-MM-DD, or what is wrong with it. `today` is YYYY-MM-DD. */
export function dateOfBirth(day: string, month: string, year: string, today: string): { dob: string } | { error: string } {
  if (!day.trim() || !month || !year.trim()) return { error: "Add the day, month and year." };
  if (!/^\d{4}$/.test(year.trim())) return { error: "Type the year in full, like 1999." };
  const dob = `${year.trim()}-${month.padStart(2, "0")}-${day.trim().padStart(2, "0")}`;
  const date = new Date(`${dob}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dob) return { error: "That date doesn't exist. Check the day and month." };
  if (dob > today) return { error: "That date is in the future. Check the year." };
  if (dob < "1900-01-01") return { error: "Check the year." };
  return { dob };
}

/** The three fields of <DateOfBirth> in a submitted form. */
export function readDateOfBirth(form: FormData, today: string) {
  const text = (key: string) => String(form.get(key) || "");
  return dateOfBirth(text("day"), text("month"), text("year"), today);
}

/** What is wrong with an email address, or undefined. The same rule as the server's. */
export function emailProblem(email: string) {
  if (!email) return "Add your email.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "That doesn't look like an email address.";
}
