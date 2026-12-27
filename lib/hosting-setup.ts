/** What to say after DigiLocker sends someone back to /host?verification=… */
export const VERIFICATION_PROBLEMS: Record<string, string> = {
  cancelled: "The check wasn't finished. You can start again whenever you're ready.",
  expired: "That took longer than 10 minutes, so the check ran out. Start again.",
  mismatch: "The check came back to a different browser from the one it started in. Start again and stay in one browser.",
  duplicate: "This ID is already linked to another Mehfil account. Each person can have one host account.",
  retired: "This ID was used by a Mehfil account that was deleted in the last 180 days, so it can't verify a new one yet. If that's a mistake, tell us through Report a concern.",
  not_linked: "Your DigiLocker account isn't linked to an Aadhaar number. Link it in DigiLocker, then start again.",
  failed: "The check didn't go through. Nothing was saved. Try again in a few minutes.",
};

/** And after Razorpay sends a host back to /host?payments=… */
export const PAYMENT_RESULTS: Record<string, { text: string; error?: boolean }> = {
  connected: { text: "Razorpay connected. You can now take payments online for priced gatherings." },
  cancelled: { text: "Razorpay wasn't connected. You can try again whenever you're ready.", error: true },
  expired: { text: "Connecting took longer than 10 minutes, so it ran out. Start again.", error: true },
  mismatch: { text: "Razorpay came back to a different browser from the one you started in. Start again and stay in one browser.", error: true },
  in_use: { text: "That Razorpay account is already connected to another Mehfil host.", error: true },
  failed: { text: "Razorpay didn't connect. Try again in a few minutes.", error: true },
};

/** "Aadhaar XXXX XXXX 1234", or just "Aadhaar" when DigiLocker didn't give the last digits. */
export const aadhaarLabel = (maskedId: string) => /\d{4}$/.test(maskedId) ? `Aadhaar ${maskedId}` : "Aadhaar";

// ---------------------------------------------------------------------------
// A half-written gathering, kept in this tab when its host leaves the page or goes to connect Razorpay
// ---------------------------------------------------------------------------
const KEY = "mehfil-unfinished-gathering";
const KEEP_FOR = 60 * 60 * 1000;
export type Unfinished<Form> = { userId: string; route: string; draftId: string | null; step: number; form: Form; at: number; /** They left to connect Razorpay, so bring them back to it. */ connecting?: boolean };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function keepUnfinished<Form>(store: Store, value: Omit<Unfinished<Form>, "at">, now = Date.now()) {
  try { store.setItem(KEY, JSON.stringify({ ...value, at: now })); } catch { /* Storage is full or blocked: the saved draft is still there. */ }
}

/** What was left unfinished, only for the same person and only for an hour. */
export function readUnfinished<Form>(store: Store, userId: string, now = Date.now()): Unfinished<Form> | null {
  try {
    const value = JSON.parse(store.getItem(KEY) || "null") as Unfinished<Form> | null;
    return value && value.userId === userId && now - value.at < KEEP_FOR ? value : null;
  } catch { return null; }
}

export function dropUnfinished(store: Store) { try { store.removeItem(KEY); } catch { /* Nothing to drop. */ } }
