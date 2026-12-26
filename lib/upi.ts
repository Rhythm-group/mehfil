/** UPI helpers shared by the server (checking a host's UPI ID) and the browser (the pay button). */

/** A UPI ID: handle@bank, e.g. "mira.kapoor@okhdfc". The same rule as the database. */
export const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9]{1,64}$/;

export function normaliseUpiId(value: string) {
  return value.trim().replace(/\s+/g, "");
}

/** A 12-digit UPI transaction reference (UTR), with spaces removed. */
export function normaliseUtr(value: string) {
  return value.replace(/\s+/g, "");
}
export const UTR_PATTERN = /^[0-9]{12}$/;

/** How long after a place is released for non-payment the guest can still give their reference.
 *  The database uses the same 30 minutes (mehfil_mark_paid). */
export const LATE_PAYMENT_MINUTES = 30;

/** The short code for a request, put in the UPI note and shown to the host to match payments. */
export function paymentCode(requestId: string) {
  return `MEHFIL ${requestId.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase()}`;
}

/**
 * A UPI payment link (NPCI's upi://pay format). Phones open their UPI app with the payee, amount
 * and note filled in; the same text in a QR code works from any UPI app's scanner.
 */
export function upiPayLink(p: { upiId: string; payeeName: string; amount: number; note: string }) {
  const params = new URLSearchParams({ pa: p.upiId, pn: p.payeeName, am: p.amount.toFixed(2), cu: "INR", tn: p.note });
  // UPI apps expect %20 for spaces, not "+".
  return `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
}
