"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  DemoAuth,
  DemoProfile,
  mockIdentityProvider,
  validateProfile,
  parseAuth,
  verifyOtp,
} from "@/lib/auth";
import type { UserRole, KycDocumentType } from "@/types/auth";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";
import AvatarPickerModal from "@/components/avatar/AvatarPickerModal";

const demoSuggestedPhones = [
  { phone: "9000000001", label: "Host (Mira)", role: "host" as UserRole },
  { phone: "9000000002", label: "Host (Dev)", role: "host" as UserRole },
  { phone: "9000000003", label: "Host (Arjun)", role: "host" as UserRole },
  { phone: "9000000006", label: "Guest (Alex)", role: "guest" as UserRole },
];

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
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  // KYC Verification state
  const [kycDocType, setKycDocType] = useState<KycDocumentType>("aadhaar");
  const [idNumber, setIdNumber] = useState("");
  const [nameOnId, setNameOnId] = useState("");
  const [kycOtpSent, setKycOtpSent] = useState(false);
  const [kycOtp, setKycOtp] = useState("");

  const otpInput = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step !== "otp" || resendIn <= 0) return;
    const timer = setTimeout(
      () => setResendIn((n) => Math.max(0, n - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [step, resendIn]);

  useEffect(() => {
    if (step === "otp") {
      otpInput.current?.focus();
    } else if (step === "phone") {
      phoneInputRef.current?.focus();
    }
  }, [step]);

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

  function handleVerifyOtp(codeToVerify: string) {
    setBusy(true);
    try {
      const verified = verifyOtp(codeToVerify);
      if (!verified) {
        setError("That code isn't right. Check it and try again. (Demo: 123456)");
        otpInput.current?.focus();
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
    } catch {
      setError("That code isn't right. Check it and try again.");
      otpInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`account-layout ${step !== "profile" ? "signin-layout" : "profile-layout"}`}
    >
      {/* Top Archival Intro / Heading */}
      <div className="account-intro">
        <h1>Sign in.</h1>
      </div>

      <div className="account-panel">
        {/* Archival Folder Header Tape & Brand */}
        <div className="auth-card-header">
          <div className="signin-brand">
            mehfil<span className="brand-asterisk">✳</span>
          </div>
          <span className="auth-step-kicker">
            {step === "role" && "✳ STEP 00 // CHOOSE CIRCLE PASS"}
            {step === "phone" && `✳ STEP 01 // ${selectedRole.toUpperCase()} PHONE ENTRY`}
            {step === "otp" && "✳ STEP 02 // 6-DIGIT VERIFICATION"}
            {step === "onboard" && "✳ STEP 03 // PERSONAL DOSSIER"}
            {step === "kyc" && "✳ STEP 04 // TRUST & SAFETY VERIFICATION"}
            {step === "profile" && "✳ YOUR COMMUNITY PASS"}
          </span>
        </div>

        {/* =========================================================================
            STEP 0: ROLE SELECTION CARDS ("Before the Login Page")
            ========================================================================= */}
        {step === "role" && (
          <div className="role-selection-view">
            <div className="auth-heading-lockup">
              <h2>How would you like to join?</h2>
              <p className="signin-subtitle">
                Select your admission pass. You can easily switch or upgrade to a host at any time.
              </p>
            </div>

            <div className="role-selection-grid">
              {/* GUEST PASS CARD */}
              <button
                type="button"
                className={`role-card role-card--guest ${selectedRole === "guest" ? "is-selected" : ""}`}
                onClick={() => {
                  setSelectedRole("guest");
                  setStep("phone");
                  setError("");
                }}
              >
                <div className="role-card__notch">GUEST PASS · 01</div>
                <div className="role-card__stamp role-card__stamp--guest">
                  <svg
                    viewBox="0 0 48 48"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="role-stamp-svg"
                    aria-hidden="true"
                  >
                    <circle
                      cx="24"
                      cy="24"
                      r="22"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      opacity="0.4"
                    />
                    <path
                      d="M14 21h20v9a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6v-9Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M34 23h3a3 3 0 0 1 3 3v0a3 3 0 0 1-3 3h-3"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M12 38h24"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M19 13c0 2-2 3-2 5"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      opacity="0.7"
                    />
                    <path
                      d="M24 11c0 2.5-2 3.5-2 6"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      opacity="0.9"
                    />
                    <path
                      d="M29 13c0 2-2 3-2 5"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      opacity="0.7"
                    />
                  </svg>
                </div>

                <div className="role-card__content">
                  <h3 className="role-card__title">Join as Guest</h3>
                  <span className="role-card__cursive">pull up a chair &amp; join the table</span>
                  <p className="role-card__desc">
                    Discover intimate gatherings in your city. RSVP to terrace chai, board games,
                    acoustic jams, and neighbourhood circles.
                  </p>

                  <ul className="role-card__perks">
                    <li>
                      <span className="perk-bullet">✓</span> Browse &amp; RSVP to curated circles
                    </li>
                    <li>
                      <span className="perk-bullet">✓</span> Instant signup with Phone &amp; OTP
                    </li>
                    <li>
                      <span className="perk-bullet">✓</span> 100% Alcohol-Free community spaces
                    </li>
                  </ul>
                </div>

                <div className="role-card__footer">
                  <span className="role-card__cta">
                    Enter as Guest <span className="cta-arrow" aria-hidden="true">→</span>
                  </span>
                </div>
              </button>

              {/* HOST STUDIO CARD */}
              <button
                type="button"
                className={`role-card role-card--host ${selectedRole === "host" ? "is-selected" : ""}`}
                onClick={() => {
                  setSelectedRole("host");
                  setStep("phone");
                  setError("");
                }}
              >
                <div className="role-card__notch role-card__notch--host">
                  HOST STUDIO · 02 🛡️
                </div>
                <div className="role-card__stamp role-card__stamp--host">
                  <svg
                    viewBox="0 0 48 48"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="role-stamp-svg"
                    aria-hidden="true"
                  >
                    <circle
                      cx="24"
                      cy="24"
                      r="22"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      opacity="0.4"
                    />
                    <path
                      d="M12 23l12-9 12 9v13a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V23Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M20 36v-8h8v8"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M24 18v3"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="36"
                      cy="15"
                      r="5.5"
                      fill="#B5502A"
                      fillOpacity="0.15"
                      stroke="#B5502A"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M34 15l1.5 1.5 3-3"
                      stroke="#B5502A"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="role-card__content">
                  <h3 className="role-card__title">Join as Host</h3>
                  <span className="role-card__cursive">open your doors &amp; gather good people</span>
                  <p className="role-card__desc">
                    Open your living room, terrace, studio, or cafe. Screen attendees, manage private
                    RSVPs, and scan door QR passes.
                  </p>

                  <ul className="role-card__perks">
                    <li>
                      <span className="perk-bullet">★</span> Aadhaar / PAN Government Trust Verification
                    </li>
                    <li>
                      <span className="perk-bullet">★</span> Door QR check-in &amp; guest screening
                    </li>
                    <li>
                      <span className="perk-bullet">★</span> Zero platform listing fees for community hosts
                    </li>
                  </ul>
                </div>

                <div className="role-card__footer">
                  <span className="role-card__cta role-card__cta--host">
                    Open Host Studio <span className="cta-arrow" aria-hidden="true">→</span>
                  </span>
                </div>
              </button>
            </div>

            {/* Direct Quick-Entry for Mobile Number */}
            <div className="role-direct-entry">
              <div className="role-divider">
                <span>or continue directly with mobile number</span>
              </div>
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
                className="role-quick-form"
              >
                <div className="phone-entry-inline">
                  <label htmlFor="role-direct-phone" className="sr">
                    Mobile number
                  </label>
                  <div className="phone-entry">
                    <span className="phone-entry-prefix">🇮🇳 +91</span>
                    <input
                      id="role-direct-phone"
                      aria-label="Mobile number"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      type="tel"
                      placeholder="98765 43210"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value.replace(/\D/g, ""));
                        setError("");
                      }}
                    />
                  </div>
                  <button type="submit" className="primary role-direct-submit">
                    Continue
                  </button>
                </div>
                {error && (
                  <p className="auth-error" role="alert">
                    {error}
                  </p>
                )}
              </form>
            </div>

            <div className="auth-footer-actions">
              <button type="button" className="text-button" onClick={onBrowse}>
                Browse gatherings first ↗
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            STEP 1: PHONE NUMBER INPUT ("Login Page")
            ========================================================================= */}
        {step === "phone" && (
          <div className="phone-view">
            {/* Active Role Pill Banner with quick change */}
            <div className="auth-role-badge-row">
              <div className="auth-role-pill">
                <span className="role-badge-icon">
                  {selectedRole === "host" ? "🏡" : "🙋‍♂️"}
                </span>
                <span className="role-badge-text">
                  Joining as <strong>{selectedRole === "host" ? "Host" : "Guest"}</strong>
                </span>
                <button
                  type="button"
                  className="role-switch-btn"
                  onClick={() => {
                    setStep("role");
                    setError("");
                  }}
                  title="Choose a different pass"
                >
                  Change
                </button>
              </div>

              <button
                type="button"
                className="auth-back"
                onClick={() => {
                  setStep("role");
                  setError("");
                }}
              >
                ← Back
              </button>
            </div>

            <div className="auth-heading-lockup">
              <h2>Sign in to your circle.</h2>
              <p className="signin-subtitle">
                Enter your 10-digit mobile number. We&apos;ll send an instant verification code.
              </p>
            </div>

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
              className="auth-form"
            >
              <label>
                <span className="label-caption">Mobile number</span>
                <div className="phone-entry">
                  <span className="phone-entry-prefix">🇮🇳 +91</span>
                  <input
                    ref={phoneInputRef}
                    aria-label="Mobile number"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    type="tel"
                    placeholder="98765 43210"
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

              {/* Demo Fast-Fill Chips */}
              <div className="demo-chip-section">
                <span className="demo-chip-title">Demo accounts:</span>
                <div className="demo-chip-row">
                  {demoSuggestedPhones.map((d) => (
                    <button
                      key={d.phone}
                      type="button"
                      className={`demo-chip ${phone === d.phone ? "is-active" : ""}`}
                      onClick={() => {
                        setPhone(d.phone);
                        setSelectedRole(d.role);
                        setError("");
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="primary auth-submit-btn">
                Continue
              </button>
            </form>

            <div className="auth-footer-actions">
              <button type="button" className="text-button" onClick={onBrowse}>
                Back to discovery ↗
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            STEP 2: OTP VERIFICATION
            ========================================================================= */}
        {step === "otp" && (
          <div className="otp-view">
            <button
              type="button"
              className="auth-back"
              onClick={() => {
                setStep("phone");
                setError("");
              }}
            >
              ← Change number (+91 {phone})
            </button>

            <div className="auth-heading-lockup">
              <h2>Check your code.</h2>
              <p className="signin-subtitle">
                Enter the 6-digit verification code sent to <strong>+91 {phone}</strong>
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerifyOtp(otp);
              }}
              className="auth-form"
            >
              <label htmlFor="demo-otp">
                <span className="label-caption">Verification code</span>
                <div className={`otp-interactive-wrap ${error ? "has-error" : ""}`}>
                  {/* Split visual cells */}
                  <div className="otp-cells-row" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, i) => (
                      <span
                        key={i}
                        className={`otp-cell ${i === otp.length ? "is-current" : ""} ${otp[i] ? "is-filled" : ""}`}
                      >
                        {otp[i] || ""}
                      </span>
                    ))}
                  </div>

                  {/* Accessible actual input */}
                  <input
                    ref={otpInput}
                    id="demo-otp"
                    aria-label="Verification code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\D/g, "").slice(0, 6);
                      setOtp(next);
                      setError("");
                      if (next.length === 6) {
                        handleVerifyOtp(next);
                      }
                    }}
                    placeholder="123456"
                    required
                  />
                </div>
              </label>

              {/* Demo Helper Badge */}
              <div className="otp-demo-helper">
                <button
                  type="button"
                  className="otp-autofill-btn"
                  onClick={() => {
                    setOtp("123456");
                    setError("");
                    handleVerifyOtp("123456");
                  }}
                >
                  ⚡ Demo code: <strong>123456</strong> (click to auto-verify)
                </button>
              </div>

              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="primary auth-submit-btn"
                disabled={busy || otp.length !== 6}
              >
                Verify code
              </button>

              <div className="resend-row">
                <span className="resend-caption">Didn&apos;t get a code?</span>
                <button
                  type="button"
                  className="resend-btn"
                  disabled={resendIn > 0}
                  onClick={() => {
                    setResendIn(30);
                    setOtp("");
                    setError("");
                    otpInput.current?.focus();
                  }}
                >
                  {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* =========================================================================
            STEP 3: PROFILE ONBOARDING (NAME & GMAIL)
            ========================================================================= */}
        {step === "onboard" && (
          <div className="onboard-view">
            <div className="auth-heading-lockup">
              <h2>Your details.</h2>
              <p className="signin-subtitle">
                Welcome to Mehfil! Tell the community how you should be known at the table.
              </p>
            </div>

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
              className="auth-form"
            >
              <label>
                <span className="label-caption">Display name</span>
                <input
                  name="name"
                  aria-label="Display name"
                  required
                  maxLength={60}
                  autoComplete="name"
                  placeholder="e.g. Aanya Sharma"
                />
              </label>

              <label>
                <span className="label-caption">Email address</span>
                <input
                  name="email"
                  type="email"
                  aria-label="Email address"
                  required
                  autoComplete="email"
                  placeholder="aanya@gmail.com"
                />
              </label>

              <div className="auth-safety-note">
                <span className="safety-note-icon">🔒</span>
                <p>
                  Mehfil values genuine privacy. Your contact info is kept confidential and only shared with approved hosts for confirmed gatherings.
                </p>
              </div>

              <button type="submit" className="primary auth-submit-btn">
                {selectedRole === "host"
                  ? "Continue to Host Verification 🔒"
                  : "Create profile ↗"}
              </button>
            </form>
          </div>
        )}

        {/* =========================================================================
            STEP 4: HOST TRUST & SAFETY KYC (AADHAAR / PAN)
            ========================================================================= */}
        {step === "kyc" && active && (
          <div className="kyc-view">
            <button
              type="button"
              className="auth-back"
              onClick={() => {
                setStep("profile");
                setError("");
              }}
            >
              ← Complete later
            </button>

            <div className="auth-heading-lockup">
              <h2>Host Identity Verification</h2>
              <p className="signin-subtitle">
                To keep intimate living rooms and terraces safe, all hosts verify their government ID before publishing circles.
              </p>
            </div>

            {/* Document Switcher Tabs */}
            <div className="kyc-tabs-row">
              <button
                type="button"
                className={`kyc-tab-btn ${kycDocType === "aadhaar" ? "is-active" : ""}`}
                onClick={() => {
                  setKycDocType("aadhaar");
                  setIdNumber("");
                  setKycOtpSent(false);
                  setError("");
                }}
              >
                UIDAI Aadhaar (Instant OTP)
              </button>
              <button
                type="button"
                className={`kyc-tab-btn ${kycDocType === "pan" ? "is-active" : ""}`}
                onClick={() => {
                  setKycDocType("pan");
                  setIdNumber("");
                  setKycOtpSent(false);
                  setError("");
                }}
              >
                Income Tax PAN Card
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
                className="auth-form"
              >
                <label>
                  <span className="label-caption">12-digit Aadhaar Number</span>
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
                <small className="kyc-compliance-note">
                  🔒 In compliance with UIDAI &amp; MeitY, raw Aadhaar numbers are never stored on our servers.
                </small>

                {kycOtpSent && (
                  <label>
                    <span className="label-caption">Enter UIDAI Aadhaar OTP</span>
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

                <button type="submit" className="primary auth-submit-btn">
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
                className="auth-form"
              >
                <label>
                  <span className="label-caption">10-character PAN Number</span>
                  <input
                    maxLength={10}
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value.toUpperCase())}
                    placeholder="ABCDE1234F"
                    required
                  />
                </label>
                <label>
                  <span className="label-caption">Full name on PAN Card</span>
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

                <button type="submit" className="primary auth-submit-btn">
                  Verify PAN &amp; Unlock Host Studio ✅
                </button>
              </form>
            )}
          </div>
        )}

        {/* =========================================================================
            STEP 5: PROFILE VIEW & HOST UPGRADE
            ========================================================================= */}
        {step === "profile" && active && (
          <div className="profile-view">
            {/* Archival Monogram Header */}
            <div className="profile-heading-flex">
              <div className="profile-user-lockup">
                <div
                  className="profile-avatar-clickable"
                  onClick={() => setShowAvatarPicker(true)}
                  title="Click to customize profile picture or identicon"
                  role="button"
                  tabIndex={0}
                >
                  <MehfilAvatar
                    name={active.name}
                    avatarConfig={active.avatar}
                    size={56}
                  />
                  <span className="avatar-badge-edit">📷</span>
                </div>
                <div>
                  <h2 className="profile-user-name">Hello, {active.name}.</h2>
                  <div className="profile-avatar-actions">
                    <span className="profile-user-sub">Mehfil Member Dossier</span>
                    <button
                      type="button"
                      className="text-button btn-change-avatar"
                      onClick={() => setShowAvatarPicker(true)}
                    >
                      📷 Change Picture / Identicon
                    </button>
                  </div>
                </div>
              </div>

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

            {/* Host Trust Safety Banner */}
            {active.hostVerified && (
              <div className="host-trust-card">
                <div className="host-trust-header">
                  <span className="host-trust-shield">🛡️</span>
                  <div>
                    <h4>Verified Mehfil Host</h4>
                    <p>Government ID Confirmed · 100% Community Trust Rating</p>
                  </div>
                  <span className="trust-verified-pill">Active</span>
                </div>
                <div className="host-trust-details">
                  <div className="trust-stat">
                    <span className="stat-label">Document</span>
                    <span className="stat-val">
                      {active.kycDocumentType === "pan" ? "Income Tax PAN" : "UIDAI Aadhaar"}
                    </span>
                  </div>
                  <div className="trust-stat">
                    <span className="stat-label">Masked ID</span>
                    <span className="stat-val">{active.kycIdMasked || "Verified"}</span>
                  </div>
                  <div className="trust-stat">
                    <span className="stat-label">Standards</span>
                    <span className="stat-val">100% Alcohol-Free</span>
                  </div>
                </div>
              </div>
            )}

            {/* Metadata Definition List */}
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

            {/* Guest-to-Host Upgrade Banner */}
            {!active.hostVerified ? (
              <div className="host-upgrade-banner">
                <div className="upgrade-icon">🏡</div>
                <div className="upgrade-content">
                  <h3>Want to host a gathering?</h3>
                  <p>
                    Verify your Aadhaar or PAN to open your living room, terrace or cafe and list events safely.
                  </p>
                  <div className="upgrade-actions">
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
                    <button
                      type="button"
                      className="secondary complete-host-setup-btn"
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await mockIdentityProvider.verifyHostAddress(true);
                          save({
                            ...active,
                            role: "host",
                            verified: true,
                            hostVerified: true,
                            kycStatus: "verified",
                          });
                          onError("Host setup complete.");
                        } catch (err) {
                          onError((err as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Complete host setup
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="verification-note text-emerald">
                ✓ Host setup complete. You are authorized to create and manage gatherings.
              </p>
            )}

            <div className="profile-cta-group">
              <button type="button" className="primary" onClick={onDone}>
                {continueLabel || (active.hostVerified ? "Open Host Studio ↗" : "Browse Gatherings ↗")}
              </button>
            </div>

            <hr className="auth-hr" />

            <div className="auth-account-switch-wrap">
              <label htmlFor="switch-demo-account-select">
                <span className="label-caption">Switch demo account</span>
                <select
                  id="switch-demo-account-select"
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
            </div>

            <button
              type="button"
              className="text-button logout-btn"
              onClick={() => {
                onChange({ ...auth, activeId: null });
                setStep("role");
                onError("You are logged out.");
              }}
            >
              Log out
            </button>
          </div>
        )}
      </div>

      {active && (
        <AvatarPickerModal
          isOpen={showAvatarPicker}
          currentAvatar={active.avatar}
          userName={active.name}
          onSave={(newAvatar) => {
            save({ ...active, avatar: newAvatar });
          }}
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
    </section>
  );
}
