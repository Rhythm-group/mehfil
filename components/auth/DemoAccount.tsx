"use client";
import { useEffect, useRef, useState } from "react";
import {
  DemoAuth,
  DemoProfile,
  mockIdentityProvider,
  validateProfile,
  parseAuth,
  verifyOtp,
} from "@/lib/auth";
import type { UserRole, KycDocumentType } from "@/types/auth";

const phones = Array.from({ length: 8 }, (_, i) => "900000000" + (i + 1));

export default function DemoAccount({
  auth,
  onChange,
  onDone,
  onBrowse,
  onError,
  continueLabel,
}: {
  auth: DemoAuth;
  onChange: (a: DemoAuth) => void;
  onDone: () => void;
  onBrowse: () => void;
  onError: (s: string) => void;
  continueLabel?: string;
}) {
  const active = auth.profiles.find((p) => p.id === auth.activeId);
  const [step, setStep] = useState<"role" | "phone" | "otp" | "onboard" | "kyc" | "profile">(
    active ? "profile" : "role",
  );
  const [selectedRole, setSelectedRole] = useState<UserRole>("guest");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [resendIn, setResendIn] = useState(0);

  // KYC Verification state
  const [kycDocType, setKycDocType] = useState<KycDocumentType>("aadhaar");
  const [idNumber, setIdNumber] = useState("");
  const [nameOnId, setNameOnId] = useState("");
  const [kycOtpSent, setKycOtpSent] = useState(false);
  const [kycOtp, setKycOtp] = useState("");

  const otpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step !== "otp" || resendIn <= 0) return;
    const timer = setTimeout(
      () => setResendIn((n) => Math.max(0, n - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [step, resendIn]);

  useEffect(() => {
    if (step === "otp") otpInput.current?.focus();
  }, [step]);

  const unusedPhone = phones.find(
    (n) => !auth.profiles.some((p) => p.phone === n),
  );

  function save(p: DemoProfile) {
    onChange(
      parseAuth(
        JSON.stringify({
          ...auth,
          profiles: auth.profiles.some((a) => a.id === p.id)
            ? auth.profiles.map((a) => (a.id === p.id ? p : a))
            : [...auth.profiles, p],
          activeId: p.id,
        }),
      ),
    );
  }

  return (
    <section
      className={`account-layout ${step !== "profile" ? "signin-layout" : ""}`}
    >
      <div className="account-intro">
        <h1>
          {step === "role"
            ? "Welcome to Mehfil."
            : step === "phone"
              ? "Sign in."
              : step === "otp"
                ? "Enter code."
                : step === "onboard"
                  ? "Your details."
                  : step === "kyc"
                    ? "Host Trust & Safety."
                    : "Your profile."}
        </h1>
      </div>

      <div className="account-panel">
        {/* STEP 0: ROLE SELECTION PROMPT CARD (UNSTOP PARADIGM) */}
        {step === "role" && (
          <>
            <div className="signin-brand" aria-hidden="true">
              mehfil<span>✳</span>
            </div>
            <h2>How would you like to join?</h2>
            <p className="signin-subtitle">
              Choose your role. You can always upgrade to a host later.
            </p>

            <div className="role-selection-grid">
              <button
                type="button"
                className="role-card"
                onClick={() => {
                  setSelectedRole("guest");
                  setStep("phone");
                  setError("");
                }}
              >
                <div className="role-card-icon">🙋‍♂️</div>
                <h3>Join as Guest</h3>
                <p>
                  Discover curated circles, RSVP to house parties, treks, board games, and mixers.
                </p>
                <span className="role-card-perk guest-perk">
                  ✓ Instant signup with Phone &amp; OTP
                </span>
              </button>

              <button
                type="button"
                className="role-card"
                onClick={() => {
                  setSelectedRole("host");
                  setStep("phone");
                  setError("");
                }}
              >
                <div className="role-card-icon">🏡</div>
                <h3>Join as Host</h3>
                <p>
                  Open your living room, terrace, cafe, or club. Manage guests and scan QR entry passes.
                </p>
                <span className="role-card-perk host-perk">
                  🔒 Verified with Aadhaar / PAN for community safety
                </span>
              </button>
            </div>

            <button className="text-button" onClick={onBrowse}>
              Browse gatherings first
            </button>
          </>
        )}

        {/* STEP 1: PHONE NUMBER */}
        {step === "phone" && (
          <>
            <button
              className="auth-back"
              onClick={() => {
                setStep("role");
                setError("");
              }}
            >
              ← Change role ({selectedRole === "host" ? "Host" : "Guest"})
            </button>
            <h2>Enter your mobile number</h2>
            <p className="signin-subtitle">
              We&apos;ll send an instant verification code to sign you in.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!/^\d{10}$/.test(phone)) {
                  setError("Enter a 10-digit mobile number.");
                  return;
                }
                setOtp("");
                setError("");
                setResendIn(30);
                setStep("otp");
              }}
            >
              <label>
                Mobile number
                <div className="phone-entry">
                  <span>+91</span>
                  <input
                    aria-label="Mobile number"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={10}
                    type="tel"
                    aria-invalid={!!error}
                    aria-describedby={error ? "phone-error" : undefined}
                    onPaste={(e) => {
                      const digits = e.clipboardData
                        .getData("text")
                        .replace(/\D/g, "");
                      if (digits.length === 12 && digits.startsWith("91")) {
                        e.preventDefault();
                        setPhone(digits.slice(2));
                        setError("");
                      }
                    }}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value.replace(/\D/g, ""));
                      setError("");
                    }}
                  />
                </div>
              </label>
              {error && (
                <p id="phone-error" className="auth-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary">Continue</button>
            </form>

            <button className="text-button" onClick={onBrowse}>
              Back to discovery
            </button>
          </>
        )}

        {/* STEP 2: OTP VERIFICATION */}
        {step === "otp" && (
          <>
            <button
              className="auth-back"
              onClick={() => {
                setStep("phone");
                setError("");
              }}
            >
              ← Back
            </button>
            <h2>Check your code</h2>
            <p className="signin-subtitle">
              Enter the code sent to <strong>+91 {phone}</strong>
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  const verified = verifyOtp(otp);
                  if (!verified) {
                    setError("Code incorrect. Use 123456 in this demo.");
                    return;
                  }
                  const existing = auth.profiles.find((p) => p.phone === phone);
                  if (existing) {
                    onChange({ ...auth, activeId: existing.id });
                    if (selectedRole === "host" && !existing.hostVerified) {
                      setStep("kyc");
                    } else {
                      setStep("profile");
                      onError(`Welcome back, ${existing.name}.`);
                    }
                  } else {
                    setStep("onboard");
                  }
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                6-digit verification code
                <input
                  ref={otpInput}
                  aria-label="Verification code"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, ""));
                    setError("");
                  }}
                  placeholder="123456"
                  required
                />
              </label>
              <small>Demo code: 123456</small>
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={busy || otp.length !== 6}>
                Verify & continue
              </button>
            </form>
          </>
        )}

        {/* STEP 3: BASIC ONBOARDING (NAME & GMAIL) */}
        {step === "onboard" && (
          <>
            <h2>Your details</h2>
            <p className="signin-subtitle">Add your name and Gmail address.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const name = String(f.get("name")).trim();
                const email = String(f.get("email")).trim();

                const p: DemoProfile = {
                  id: crypto.randomUUID(),
                  phone,
                  name,
                  email,
                  role: selectedRole,
                  verified: true,
                  hostVerified: false,
                  kycStatus: "unverified",
                };

                try {
                  validateProfile(p);
                  save(p);
                  if (selectedRole === "host") {
                    setStep("kyc");
                    onError("Details saved. Next, verify your Aadhaar or PAN to host.");
                  } else {
                    setStep("profile");
                    onError("Welcome to Mehfil! Your profile is ready.");
                  }
                } catch (err) {
                  onError((err as Error).message);
                }
              }}
            >
              <label>
                Full name
                <input
                  name="name"
                  required
                  maxLength={60}
                  autoComplete="name"
                  placeholder="e.g. Aanya Sharma"
                />
              </label>
              <label>
                Gmail / Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="aanya@gmail.com"
                />
              </label>
              <button className="primary">
                {selectedRole === "host" ? "Continue to Host Verification 🔒" : "Create guest profile ↗"}
              </button>
            </form>
          </>
        )}

        {/* STEP 4: HOST TRUST & SAFETY KYC (AADHAAR / PAN VERIFICATION) */}
        {step === "kyc" && active && (
          <>
            <button
              className="auth-back"
              onClick={() => {
                setStep("profile");
                setError("");
              }}
            >
              ← Complete later
            </button>
            <h2>Host Identity Verification</h2>
            <p className="signin-subtitle" style={{ fontSize: "0.95rem" }}>
              To keep gatherings safe for everyone, all hosts verify their government ID before publishing events.
            </p>

            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
              <button
                type="button"
                className={kycDocType === "aadhaar" ? "primary" : "secondary"}
                onClick={() => {
                  setKycDocType("aadhaar");
                  setIdNumber("");
                  setKycOtpSent(false);
                  setError("");
                }}
              >
                Aadhaar (OTP)
              </button>
              <button
                type="button"
                className={kycDocType === "pan" ? "primary" : "secondary"}
                onClick={() => {
                  setKycDocType("pan");
                  setIdNumber("");
                  setKycOtpSent(false);
                  setError("");
                }}
              >
                PAN Card
              </button>
            </div>

            {kycDocType === "aadhaar" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!kycOtpSent) {
                    if (!/^\d{12}$/.test(idNumber)) {
                      setError("Enter a valid 12-digit Aadhaar number.");
                      return;
                    }
                    setKycOtpSent(true);
                    setError("");
                    onError("UIDAI OTP sent to Aadhaar-linked mobile (Use demo: 123456).");
                  } else {
                    if (kycOtp !== "123456") {
                      setError("Invalid Aadhaar OTP. Enter demo code 123456.");
                      return;
                    }
                    const masked = `XXXX-XXXX-${idNumber.slice(-4)}`;
                    const updated: DemoProfile = {
                      ...active,
                      role: "host",
                      hostVerified: true,
                      kycStatus: "verified",
                      kycDocumentType: "aadhaar",
                      kycIdMasked: masked,
                      kycVerifiedAt: new Date().toISOString(),
                    };
                    save(updated);
                    setStep("profile");
                    onError("✓ Aadhaar verified! You are now an official Mehfil Host.");
                  }
                }}
              >
                <label>
                  12-digit Aadhaar Number
                  <input
                    type="password"
                    maxLength={12}
                    value={idNumber}
                    disabled={kycOtpSent}
                    onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, ""))}
                    placeholder="•••• •••• 1234"
                    required
                  />
                </label>
                <small style={{ display: "block", marginBottom: "0.75rem", color: "var(--muted, #64748b)" }}>
                  🔒 In compliance with UIDAI, your raw Aadhaar is never stored.
                </small>

                {kycOtpSent && (
                  <label>
                    Enter UIDAI Aadhaar OTP
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      value={kycOtp}
                      onChange={(e) => setKycOtp(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                      required
                    />
                  </label>
                )}

                {error && (
                  <p className="auth-error" role="alert">
                    {error}
                  </p>
                )}

                <button className="primary" style={{ marginTop: "0.5rem" }}>
                  {kycOtpSent ? "Verify & Unlock Host Studio ✅" : "Send Aadhaar OTP ↗"}
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(idNumber)) {
                    setError("Enter a valid 10-character PAN (e.g. ABCDE1234F).");
                    return;
                  }
                  if (!nameOnId.trim()) {
                    setError("Enter your full name as printed on your PAN card.");
                    return;
                  }
                  const masked = `${idNumber.slice(0, 2)}XXXXX${idNumber.slice(-3).toUpperCase()}`;
                  const updated: DemoProfile = {
                    ...active,
                    role: "host",
                    hostVerified: true,
                    kycStatus: "verified",
                    kycDocumentType: "pan",
                    kycIdMasked: masked,
                    kycVerifiedAt: new Date().toISOString(),
                  };
                  save(updated);
                  setStep("profile");
                  onError("✓ PAN verified! You are now an official Mehfil Host.");
                }}
              >
                <label>
                  10-character PAN Number
                  <input
                    maxLength={10}
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value.toUpperCase())}
                    placeholder="ABCDE1234F"
                    required
                  />
                </label>
                <label>
                  Full name on PAN Card
                  <input
                    value={nameOnId}
                    onChange={(e) => setNameOnId(e.target.value)}
                    placeholder="e.g. Aanya Sharma"
                    required
                  />
                </label>
                {error && (
                  <p className="auth-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="primary" style={{ marginTop: "0.5rem" }}>
                  Verify PAN & Unlock Host Studio ✅
                </button>
              </form>
            )}
          </>
        )}

        {/* STEP 5: PROFILE VIEW & GUEST-TO-HOST UPGRADE */}
        {step === "profile" && active && (
          <>
            <div className="profile-heading-flex">
              <h2>Hello, {active.name}.</h2>
              {active.hostVerified ? (
                <span className="verified-badge-pill">
                  <span className="badge-shield">🛡️</span> Verified Host
                </span>
              ) : (
                <span className="guest-badge-pill">
                  <span>🙋‍♂️</span> Guest Profile
                </span>
              )}
            </div>

            {active.hostVerified && (
              <div className="host-trust-card">
                <div className="host-trust-header">
                  <span className="host-trust-shield">🛡️</span>
                  <div>
                    <h4>Verified Mehfil Host</h4>
                    <p>Government ID Confirmed · 100% Trust Rating</p>
                  </div>
                  <span className="trust-verified-pill">Active</span>
                </div>
                <div className="host-trust-details">
                  <div className="trust-stat">
                    <span className="stat-label">Document</span>
                    <span className="stat-val">
                      {active.kycDocumentType === "pan" ? "PAN Card" : "UIDAI Aadhaar"}
                    </span>
                  </div>
                  <div className="trust-stat">
                    <span className="stat-label">Masked ID</span>
                    <span className="stat-val">{active.kycIdMasked || "Verified"}</span>
                  </div>
                  <div className="trust-stat">
                    <span className="stat-label">Safety Standards</span>
                    <span className="stat-val">100% Alcohol-Free</span>
                  </div>
                </div>
              </div>
            )}

            <dl className="facts">
              <div>
                <dt>Role</dt>
                <dd>{active.hostVerified ? "Organizer / Host" : "Guest / Attendee"}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>+91 {active.phone}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{active.email}</dd>
              </div>
              <div>
                <dt>Trust &amp; Safety</dt>
                <dd>
                  {active.hostVerified ? (
                    <span className="text-emerald">
                      ✓ {active.kycDocumentType === "pan" ? "PAN" : "Aadhaar"} Verified
                    </span>
                  ) : (
                    "Unverified (Guest mode)"
                  )}
                </dd>
              </div>
            </dl>

            {/* Guest-to-Host Upgrade Section */}
            {!active.hostVerified ? (
              <div className="host-upgrade-banner">
                <div className="upgrade-icon">🏡</div>
                <div className="upgrade-content">
                  <h3>Want to host a gathering?</h3>
                  <p>
                    Verify your Aadhaar or PAN to open your living room, terrace or cafe and list events safely.
                  </p>
                  <button
                    type="button"
                    className="primary host-upgrade-btn"
                    onClick={() => {
                      setStep("kyc");
                      setError("");
                    }}
                  >
                    Verify ID &amp; Unlock Host Studio 🔒
                  </button>
                </div>
              </div>
            ) : null}

            <div className="profile-cta-group">
              <button className="primary" onClick={onDone}>
                {continueLabel || (active.hostVerified ? "Open Host Studio ↗" : "Browse Gatherings ↗")}
              </button>
            </div>
            <hr />
            <label>
              Switch demo account
              <select
                aria-label="Switch account"
                value={active.id}
                onChange={(e) => {
                  onChange({ ...auth, activeId: e.target.value });
                  onError("Account switched.");
                }}
              >
                {auth.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.hostVerified ? "Host (Verified)" : "Guest"}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="text-button"
              onClick={() => {
                onChange({ ...auth, activeId: null });
                setStep("role");
                onError("You are logged out.");
              }}
            >
              Log out
            </button>
          </>
        )}
      </div>
    </section>
  );
}
