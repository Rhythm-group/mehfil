"use client";
import { useEffect, useRef, useState } from "react";
import {
  DemoAuth,
  DemoProfile,
  mockIdentityProvider,
  validateProfile,
  parseAuth,
  verifyOtp,
} from "../lib/auth";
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
  const active = auth.profiles.find((p) => p.id === auth.activeId),
    [step, setStep] = useState(active ? "profile" : "phone"),
    [phone, setPhone] = useState(""),
    [busy, setBusy] = useState(false),
    [otp, setOtp] = useState(""),
    [error, setError] = useState(""),
    [resendIn, setResendIn] = useState(0);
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
          {step === "phone"
            ? "Sign in."
            : step === "otp"
              ? "Enter code."
              : step === "onboard"
                ? "Create your profile."
                : "Your profile."}
        </h1>
      </div>
      <div className="account-panel">
        {step === "phone" && (
          <>
            <div className="signin-brand" aria-hidden="true">
              mehfil<span>✳</span>
            </div>

            <h2>Welcome to Mehfil</h2>
            <p className="signin-subtitle">
              Sign in or create an account to make your next plan.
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
              Enter the 6-digit code for <strong>+91 {phone}</strong>.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  verifyOtp(otp);
                  setError("");
                  const p = auth.profiles.find((a) => a.phone === phone);
                  if (p) {
                    onChange({ ...auth, activeId: p.id });
                    setStep("profile");
                    onError("You are signed in.");
                  } else setStep("onboard");
                } catch (err) {
                  setError("That code isn't right. Check it and try again.");
                  otpInput.current?.focus();
                }
              }}
            >
              <label htmlFor="demo-otp" className="otp-label">
                Verification code
              </label>
              <div className={`otp-entry ${error ? "has-error" : ""}`}>
                <div className="otp-boxes" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <span
                      key={i}
                      className={i === otp.length ? "digit-current" : ""}
                    >
                      {otp[i] || ""}
                    </span>
                  ))}
                </div>

                <input
                  ref={otpInput}
                  id="demo-otp"
                  name="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  aria-describedby={error ? "otp-help otp-error" : "otp-help"}
                  aria-invalid={!!error}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setError("");
                  }}
                />
              </div>
              <p id="otp-help" className="sr">
                Enter all six digits. You can paste the full code.
              </p>
              {error && (
                <p id="otp-error" className="auth-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary">Verify code</button>
            </form>
            <div className="resend-row">
              <span>Didn't get a code?</span>
              <button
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

            <button
              className="text-button"
              onClick={() => {
                setStep("phone");
                setError("");
              }}
            >
              Use another number
            </button>
          </>
        )}
        {step === "onboard" && (
          <>
            <h2>Your details</h2>
            <p className="signin-subtitle">Add your name and email.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  p: DemoProfile = {
                    id: crypto.randomUUID(),
                    phone,
                    name: String(f.get("name")).trim(),
                    email: String(f.get("email")).trim(),
                    verified: true,
                    hostVerified: false,
                  };
                try {
                  validateProfile(p);
                  save(p);
                  setStep("profile");
                  onError("Your profile is ready.");
                } catch (err) {
                  onError((err as Error).message);
                }
              }}
            >
              <label>
                Display name
                <input
                  name="name"
                  required
                  maxLength={60}
                  autoComplete="name"
                  placeholder="Your name"
                />
              </label>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@gmail.com"
                />
              </label>
              <button className="primary">Create profile</button>
            </form>
          </>
        )}
        {step === "profile" && active && (
          <>
            <h2>Hello, {active.name}.</h2>
            <dl className="facts">
              <div>
                <dt>Phone</dt>
                <dd>+91 {active.phone} · Verification code</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{active.email}</dd>
              </div>
              <div>
                <dt>Hosting</dt>
                <dd>
                  {active.hostVerified ? "✓ Host setup complete" : "Not set up"}
                </dd>
              </div>
            </dl>
            {!active.hostVerified ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await mockIdentityProvider.verifyHostAddress(true);
                    save({ ...active, verified: true, hostVerified: true });
                    onError("Host setup complete.");
                  } catch (err) {
                    onError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <h3>Ready to host?</h3>
                <p>Set up your host profile for small, free gatherings.</p>
                <p>
                  Keep gatherings alcohol-free and show any entry price clearly.{" "}
                </p>
                <button className="primary" disabled={busy}>
                  Complete host setup
                </button>
              </form>
            ) : (
              <p className="verification-note">✓ Host setup complete.</p>
            )}
            <button className="secondary" onClick={onDone}>
              {continueLabel || "Continue to gatherings"} ↗
            </button>
            <hr />
            <label>
              Switch account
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
                    {p.name} · {p.hostVerified ? "host" : "guest"}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="text-button"
              onClick={() => {
                onChange({ ...auth, activeId: null });
                setStep("phone");
                onError("You are logged out. Sign in to access private rooms.");
              }}
            >
              Log out
            </button>
            {unusedPhone && (
              <button
                className="text-button"
                onClick={() => {
                  setPhone(unusedPhone);
                  setStep("phone");
                }}
              >
                Create another profile
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
