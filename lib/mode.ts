export function isDemoMode() {
  const mode = process.env.NEXT_PUBLIC_MEHFIL_MODE;
  return mode === "demo" || (mode !== "production" && process.env.NODE_ENV === "development");
}
