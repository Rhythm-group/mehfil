export type DemoProfile = {
  id: string;
  name: string;
  phone: string;
  dob?: string;
  email: string;
  verified: boolean;
  hostVerified: boolean;
};
export type DemoAuth = { profiles: DemoProfile[]; activeId: string | null };
export const MAX_LOCAL_PROFILES = 100;
export const AUTH_KEY = "mehfil-demo-auth-v1";
export const demoProfiles: DemoProfile[] = [
  {
    id: "You",
    name: "Aanya",
    phone: "9000000001",
    dob: "2000-06-15",
    email: "aanya@example.com",
    verified: false,
    hostVerified: false,
  },
  {
    id: "Mira",
    name: "Mira",
    phone: "9000000002",
    dob: "1997-08-11",
    email: "mira@example.com",
    verified: true,
    hostVerified: true,
  },
  {
    id: "Dev",
    name: "Dev",
    phone: "9000000003",
    dob: "2001-02-22",
    email: "dev@example.com",
    verified: true,
    hostVerified: false,
  },
  {
    id: "Arjun",
    name: "Arjun",
    phone: "9000000004",
    dob: "1998-03-12",
    email: "arjun@example.com",
    verified: true,
    hostVerified: true,
  },
  {
    id: "Neha",
    name: "Neha",
    phone: "9000000005",
    dob: "1999-11-03",
    email: "neha@example.com",
    verified: true,
    hostVerified: true,
  },
];
const puneHosts = [
  "Rohan",
  "Sneha",
  "Aditya",
  "Omkar",
  "Isha",
  "Ananya",
  "Pranav",
].map((name, i) => ({
  id: name,
  name,
  phone: `90000000${String(i + 10).padStart(2, "0")}`,
  email: `${name.toLowerCase()}@example.com`,
  verified: true,
  hostVerified: true,
}));
demoProfiles.push(...puneHosts);
export const initialAuth: DemoAuth = { profiles: demoProfiles, activeId: null };
export function isAdult(dob: string, on = "2026-10-29") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const d = new Date(dob + "T00:00:00Z");
  if (
    !Number.isFinite(d.getTime()) ||
    d.toISOString().slice(0, 10) !== dob ||
    dob < "1900-01-01" ||
    dob > on
  )
    return false;
  const [year, month, day] = on.split("-").map(Number),
    [by, bm, bd] = dob.split("-").map(Number);
  return year - by - (month < bm || (month === bm && day < bd) ? 1 : 0) >= 18;
}
export function validateProfile(p: DemoProfile) {
  if (!p || typeof p.name !== "string" || !p.name.trim() || p.name.length > 60)
    throw Error("Enter a name, 1 to 60 characters.");
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(p.email))
    throw Error("Enter a valid email address, like name@gmail.com.");
  if (!/^\d{10}$/.test(p.phone)) throw Error("Enter a 10-digit mobile number.");
}
export function parseAuth(raw: string): DemoAuth {
  const a: DemoAuth = JSON.parse(raw);
  if (
    !a ||
    !Array.isArray(a.profiles) ||
    !a.profiles.length ||
    a.profiles.length > MAX_LOCAL_PROFILES
  )
    throw Error("Invalid accounts.");
  a.profiles.forEach((p) => {
    validateProfile(p);
    if (
      typeof p.id !== "string" ||
      !p.id.trim() ||
      typeof p.verified !== "boolean" ||
      typeof p.hostVerified !== "boolean"
    )
      throw Error("Invalid profile.");
  });
  if (
    new Set(a.profiles.map((p) => p.id)).size !== a.profiles.length ||
    new Set(a.profiles.map((p) => p.phone)).size !== a.profiles.length
  )
    throw Error("Duplicate accounts.");
  if (a.activeId !== null && !a.profiles.some((p) => p.id === a.activeId))
    throw Error("Invalid session.");
  for (const host of puneHosts)
    if (!a.profiles.some((p) => p.id === host.id || p.phone === host.phone))
      a.profiles.push({ ...host });
  if (a.profiles.length > MAX_LOCAL_PROFILES)
    throw Error(
      "This device has reached its saved-profile limit. Use an existing profile or reset activity.",
    );
  return a;
}
export const mockIdentityProvider = {
  verify: async (consent: boolean) => {
    if (!consent) throw Error("Confirm your profile details.");
    return { verified: true as const, provider: "demo" as const };
  },
  verifyHostAddress: async (consent: boolean) => {
    if (!consent) throw Error("Confirm the house rules.");
    return { hostVerified: true as const, provider: "demo" as const };
  },
};
export function verifyOtp(code: string) {
  if (code !== "123456") throw Error("That code is not correct. Try again.");
  return true;
}
