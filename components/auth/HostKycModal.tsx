"use client";

import React, { useState, useEffect, useRef } from "react";
import type { DemoAuth, DemoProfile, KycDocumentType } from "@/types/auth";
import { KycService } from "@/server/services/kyc.service";
import { parseAuth } from "@/lib/auth";

export interface HostKycModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: DemoProfile | null;
  auth: DemoAuth;
  onUpdateAuth: (updated: DemoAuth) => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}

export default function HostKycModal({
  isOpen,
  onClose,
  profile,
  auth,
  onUpdateAuth,
  onSuccess,
  onError,
}: HostKycModalProps) {
  const [docType, setDocType] = useState<KycDocumentType>("aadhaar");
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [aadhaarOtp, setAadhaarOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [resendTimer, setResendTimer] = useState(30);
  const [panNumber, setPanNumber] = useState("");
  const [nameOnPan, setNameOnPan] = useState(profile?.name || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setAadhaarNumber("");
      setAadhaarOtp("");
      setOtpSent(false);
      setPanNumber("");
      setNameOnPan(profile?.name || "");
      setError("");
      setBusy(false);
      setVerifiedSuccess(false);
    }
  }, [isOpen, profile]);

  useEffect(() => {
    if (!otpSent || resendTimer <= 0) return;
    const interval = setInterval(() => {
      setResendTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [otpSent, resendTimer]);

  useEffect(() => {
    if (otpSent && otpInputRef.current) {
      otpInputRef.current.focus();
    }
  }, [otpSent]);

  if (!isOpen || !profile) return null;

  const handleSendAadhaarOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = aadhaarNumber.replace(/\D/g, "");
    if (clean.length !== 12) {
      setError("Please enter a valid 12-digit Aadhaar number.");
      return;
    }
    setError("");
    setBusy(true);

    const res = KycService.requestAadhaarOtp(clean);
    setBusy(false);
    if (!res.success) {
      setError(res.message);
      return;
    }

    setOtpSent(true);
    setResendTimer(30);
    onError("UIDAI OTP sent! Enter demo code 123456.");
  };

  const handleVerifyAadhaar = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = aadhaarNumber.replace(/\D/g, "");
    if (aadhaarOtp.trim() !== "123456") {
      setError("Incorrect OTP. For this demo, please enter 123456.");
      return;
    }

    setError("");
    setBusy(true);

    const res = KycService.verifyAadhaar(profile.id, clean, aadhaarOtp.trim());
    setBusy(false);

    if (!res.success) {
      setError(res.message);
      return;
    }

    const masked = `XXXX-XXXX-${clean.slice(-4)}`;
    const updatedProfile: DemoProfile = {
      ...profile,
      role: "host",
      hostVerified: true,
      kycStatus: "verified",
      kycDocumentType: "aadhaar",
      kycIdMasked: masked,
      kycVerifiedAt: new Date().toISOString(),
    };

    const newAuth: DemoAuth = {
      ...auth,
      profiles: auth.profiles.map((p) => (p.id === profile.id ? updatedProfile : p)),
      activeId: profile.id,
    };

    onUpdateAuth(parseAuth(JSON.stringify(newAuth)));
    setVerifiedSuccess(true);
    onError("✓ Aadhaar verified! You are now an official Mehfil Host.");

    setTimeout(() => {
      onSuccess();
    }, 1200);
  };

  const handleVerifyPan = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPan = panNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      setError("Please enter a valid 10-character PAN (e.g., ABCDE1234F).");
      return;
    }
    if (!nameOnPan.trim()) {
      setError("Please enter your full name as printed on your PAN card.");
      return;
    }

    setError("");
    setBusy(true);

    const res = KycService.verifyPan(profile.id, cleanPan, nameOnPan.trim());
    setBusy(false);

    if (!res.success) {
      setError(res.message);
      return;
    }

    const masked = `${cleanPan.slice(0, 2)}XXXXX${cleanPan.slice(-3)}`;
    const updatedProfile: DemoProfile = {
      ...profile,
      role: "host",
      hostVerified: true,
      kycStatus: "verified",
      kycDocumentType: "pan",
      kycIdMasked: masked,
      kycVerifiedAt: new Date().toISOString(),
    };

    const newAuth: DemoAuth = {
      ...auth,
      profiles: auth.profiles.map((p) => (p.id === profile.id ? updatedProfile : p)),
      activeId: profile.id,
    };

    onUpdateAuth(parseAuth(JSON.stringify(newAuth)));
    setVerifiedSuccess(true);
    onError("✓ PAN verified! You are now an official Mehfil Host.");

    setTimeout(() => {
      onSuccess();
    }, 1200);
  };

  return (
    <div className="host-kyc-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="kyc-title">
      <div className="host-kyc-modal-dialog">
        <button
          type="button"
          className="modal-close-btn"
          onClick={onClose}
          aria-label="Close verification modal"
        >
          ×
        </button>

        {verifiedSuccess ? (
          <div className="kyc-success-view">
            <div className="kyc-badge-icon" aria-hidden="true">🛡️</div>
            <h2 className="kyc-success-title">Identity Verified!</h2>
            <p className="kyc-success-desc">
              Welcome to the Mehfil Host Community. You are authorized to host gatherings, manage attendee quotas, and issue entry passes.
            </p>
            <div className="kyc-status-pill">
              <span>✓ Verified Host Status Activated</span>
            </div>
          </div>
        ) : (
          <>
            <div className="kyc-header">
              <div className="kyc-shield-pill">
                <span className="shield-icon">🛡️</span> TRUST &amp; SAFETY
              </div>
              <h2 id="kyc-title" className="kyc-modal-title">
                Host Government ID Verification
              </h2>
              <p className="kyc-modal-subtitle">
                Mehfil enforces a strict 100% alcohol-free, verified community policy. Before hosting, verify your government identity.
              </p>
            </div>

            {/* Document Selection Tabs */}
            <div className="host-kyc-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={docType === "aadhaar"}
                className={`host-kyc-tab-btn ${docType === "aadhaar" ? "is-active" : ""}`}
                onClick={() => {
                  setDocType("aadhaar");
                  setError("");
                  setOtpSent(false);
                }}
              >
                Aadhaar (Instant OTP)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={docType === "pan"}
                className={`host-kyc-tab-btn ${docType === "pan" ? "is-active" : ""}`}
                onClick={() => {
                  setDocType("pan");
                  setError("");
                }}
              >
                PAN Card
              </button>
            </div>

            {/* AADHAAR FLOW */}
            {docType === "aadhaar" && (
              <div className="kyc-form-wrap">
                {!otpSent ? (
                  <form onSubmit={handleSendAadhaarOtp} className="kyc-step-form">
                    <label className="kyc-input-label">
                      <span>12-Digit Aadhaar Number</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        placeholder="•••• •••• 1234"
                        value={aadhaarNumber}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 12);
                          // Format in 4-digit chunks
                          const formatted = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
                          setAadhaarNumber(formatted);
                          setError("");
                        }}
                        autoFocus
                        required
                        className="kyc-text-input"
                      />
                    </label>

                    <div className="kyc-privacy-callout">
                      <span className="lock-glyph">🔒</span>
                      <small>
                        In strict compliance with UIDAI regulations, your raw Aadhaar number is never stored on Mehfil servers.
                      </small>
                    </div>

                    {error && (
                      <p className="kyc-error-banner" role="alert">
                        {error}
                      </p>
                    )}

                    <div className="kyc-action-row">
                      <button type="button" className="kyc-cancel-btn" onClick={onClose}>
                        Cancel
                      </button>
                      <button type="submit" className="kyc-submit-btn" disabled={busy || aadhaarNumber.replace(/\D/g, "").length !== 12}>
                        {busy ? "Sending OTP..." : "Send UIDAI OTP ↗"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyAadhaar} className="kyc-step-form">
                    <div className="kyc-phone-hint">
                      Code sent to registered mobile for Aadhaar ending in{" "}
                      <strong>{aadhaarNumber.slice(-4)}</strong>.
                    </div>

                    <label className="kyc-input-label">
                      <span>6-Digit Verification Code</span>
                      <input
                        ref={otpInputRef}
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={aadhaarOtp}
                        onChange={(e) => {
                          setAadhaarOtp(e.target.value.replace(/\D/g, ""));
                          setError("");
                        }}
                        required
                        className="kyc-text-input is-otp"
                      />
                    </label>

                    <div className="kyc-demo-helper">
                      <span>Demo OTP: <strong>123456</strong></span>
                      {resendTimer > 0 ? (
                        <span className="resend-countdown">Resend in {resendTimer}s</span>
                      ) : (
                        <button
                          type="button"
                          className="resend-link-btn"
                          onClick={() => {
                            setResendTimer(30);
                            onError("New demo OTP sent (123456).");
                          }}
                        >
                          Resend OTP
                        </button>
                      )}
                    </div>

                    {error && (
                      <p className="kyc-error-banner" role="alert">
                        {error}
                      </p>
                    )}

                    <div className="kyc-action-row">
                      <button
                        type="button"
                        className="kyc-cancel-btn"
                        onClick={() => {
                          setOtpSent(false);
                          setAadhaarOtp("");
                          setError("");
                        }}
                      >
                        ← Back
                      </button>
                      <button
                        type="submit"
                        className="kyc-submit-btn"
                        disabled={busy || aadhaarOtp.length !== 6}
                      >
                        {busy ? "Verifying..." : "Verify & Unlock Hosting 🛡️"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* PAN FLOW */}
            {docType === "pan" && (
              <form onSubmit={handleVerifyPan} className="kyc-step-form">
                <label className="kyc-input-label">
                  <span>10-Character PAN Number</span>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="ABCDE1234F"
                    value={panNumber}
                    onChange={(e) => {
                      setPanNumber(e.target.value.toUpperCase());
                      setError("");
                    }}
                    required
                    className="kyc-text-input"
                  />
                </label>

                <label className="kyc-input-label">
                  <span>Full Name as per PAN Card</span>
                  <input
                    type="text"
                    placeholder="e.g. Aanya Sharma"
                    value={nameOnPan}
                    onChange={(e) => {
                      setNameOnPan(e.target.value);
                      setError("");
                    }}
                    required
                    className="kyc-text-input"
                  />
                </label>

                <div className="kyc-privacy-callout">
                  <span className="lock-glyph">🔒</span>
                  <small>
                    Verified with Income Tax Department records. Your PAN is stored securely in masked format.
                  </small>
                </div>

                {error && (
                  <p className="kyc-error-banner" role="alert">
                    {error}
                  </p>
                )}

                <div className="kyc-action-row">
                  <button type="button" className="kyc-cancel-btn" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="kyc-submit-btn"
                    disabled={busy || panNumber.trim().length !== 10 || !nameOnPan.trim()}
                  >
                    {busy ? "Verifying PAN..." : "Verify PAN & Unlock Hosting 🛡️"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

