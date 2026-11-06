"use client";

import React, { useState } from "react";
import type { Event, Request, DemoProfile, JoinAnswers, Gender } from "@/types";
import Art from "@/components/layout/Art";
import { dateLabel, timeLabel, priceLabel } from "@/components/layout/formatters";
import MehfilAvatar from "@/components/avatar/MehfilAvatar";

export interface PaymentCheckoutProps {
  event: Event;
  user: string;
  profile?: DemoProfile;
  mine?: Request;
  initialAnswers?: JoinAnswers;
  initialNote?: string;
  onGo: (view: string, eventId?: string) => void;
  onConfirmPayment: (details: {
    paymentMethod: "upi" | "card" | "netbanking" | "venue";
    paymentId: string;
    amount: number;
    answers?: JoinAnswers;
    note?: string;
    gender?: Gender;
  }) => Promise<boolean | void>;
  onBack?: () => void;
}

type PaymentMethod = "upi" | "card" | "netbanking" | "venue";
type UpiOption = "gpay" | "phonepe" | "paytm" | "custom" | "qr";

const POPULAR_BANKS = [
  { id: "hdfc", name: "HDFC Bank", short: "HDFC" },
  { id: "icici", name: "ICICI Bank", short: "ICICI" },
  { id: "sbi", name: "State Bank of India", short: "SBI" },
  { id: "axis", name: "Axis Bank", short: "AXIS" },
  { id: "kotak", name: "Kotak Mahindra", short: "KOTAK" },
];

export default function PaymentCheckout({
  event,
  user,
  profile,
  mine,
  initialAnswers,
  initialNote = "",
  onGo,
  onConfirmPayment,
  onBack,
}: PaymentCheckoutProps) {
  const price = event.priceInr || 0;

  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [upiOption, setUpiOption] = useState<UpiOption>("gpay");
  const [customUpi, setCustomUpi] = useState("");
  const [selectedBank, setSelectedBank] = useState("hdfc");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [cardName, setCardName] = useState(profile?.name || "");

  // Form states
  const [note, setNote] = useState(initialNote);
  const [gender, setGender] = useState<Gender>(initialAnswers?.gender || "prefer_not_to_say");

  // Flow states
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(mine?.paymentStatus === "paid");
  const [receiptData, setReceiptData] = useState<{
    txId: string;
    amount: number;
    methodLabel: string;
    paidAt: string;
  } | null>(
    mine?.paymentStatus === "paid"
      ? {
        txId: mine.paymentId || `MF-TXN-${event.id.toUpperCase()}`,
        amount: mine.paidAmount || price,
        methodLabel: mine.paymentMethod?.toUpperCase() || "ONLINE",
        paidAt: mine.paidAt || "Earlier",
      }
      : null,
  );
  const [errorNotice, setErrorNotice] = useState("");

  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "").slice(0, 16);
    const formatted = raw.replace(/(\d{4})(?=\d)/g, "$1 ");
    setCardNumber(formatted);
  };

  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "").slice(0, 4);
    if (raw.length >= 3) {
      setCardExpiry(`${raw.slice(0, 2)}/${raw.slice(2)}`);
    } else {
      setCardExpiry(raw);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice("");

    // Validation
    if (method === "upi" && upiOption === "custom") {
      if (!customUpi.includes("@") || customUpi.length < 5) {
        setErrorNotice("Please enter a valid UPI ID (e.g., yourname@okhdfcbank)");
        return;
      }
    } else if (method === "card") {
      if (cardNumber.replace(/\s/g, "").length < 15) {
        setErrorNotice("Please enter a valid 16-digit card number");
        return;
      }
      if (cardExpiry.length < 5) {
        setErrorNotice("Please enter a valid card expiry date (MM/YY)");
        return;
      }
      if (cardCvv.length < 3) {
        setErrorNotice("Please enter a valid 3-digit CVV");
        return;
      }
    }

    setIsProcessing(true);

    const txId = `MF-TXN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const methodLabel =
      method === "upi"
        ? `UPI (${upiOption === "custom" ? customUpi : upiOption.toUpperCase()})`
        : method === "card"
          ? `Card (ending in ${cardNumber.slice(-4)})`
          : method === "netbanking"
            ? `Net Banking (${selectedBank.toUpperCase()})`
            : "Pay at Venue";

    try {
      // Simulate modern banking / UPI micro-delay
      await new Promise((resolve) => setTimeout(resolve, 1400));

      await onConfirmPayment({
        paymentMethod: method,
        paymentId: txId,
        amount: price,
        note,
        gender,
        answers: initialAnswers,
      });

      setReceiptData({
        txId,
        amount: price,
        methodLabel,
        paidAt: new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          day: "numeric",
          month: "short",
        }),
      });
      setIsSuccess(true);
    } catch (err) {
      setErrorNotice((err as Error).message || "Payment authorization failed. Please try another method.");
    } finally {
      setIsProcessing(false);
    }
  };

  // ----------------------------------------------------
  // SUCCESS / RECEIPT SCREEN
  // ----------------------------------------------------
  if (isSuccess && receiptData) {
    return (
      <div className="payment-page">
        <div className="payment-success-card">
          <div className="payment-success-badge">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <p className="eyebrow">CONFIRMED &amp; SECURED</p>
          <h2>
            {method === "venue" ? "Spot Reserved at Venue!" : "Payment Successful!"}
          </h2>
          <p className="payment-success-sub">
            {method === "venue"
              ? `You're confirmed for ${event.title}. Pay ₹${price} to the host at the venue.`
              : `Your spot for ${event.title} is secured. We've notified the host.`}
          </p>

          <div className="receipt-panel">
            <div className="receipt-row">
              <span>Transaction Ref</span>
              <strong>{receiptData.txId}</strong>
            </div>
            <div className="receipt-row">
              <span>Gathering</span>
              <strong>{event.title}</strong>
            </div>
            <div className="receipt-row">
              <span>Date &amp; Time</span>
              <strong>
                {dateLabel(event.date)} · {timeLabel(event.time)} IST
              </strong>
            </div>
            <div className="receipt-row">
              <span>Venue Area</span>
              <strong>
                {event.area}
                {event.city ? `, ${event.city}` : ""}
              </strong>
            </div>
            <div className="receipt-row">
              <span>Payment Mode</span>
              <strong>{receiptData.methodLabel}</strong>
            </div>
            <div className="receipt-row receipt-row--total">
              <span>Amount {method === "venue" ? "Payable at Venue" : "Paid"}</span>
              <strong>₹{receiptData.amount.toLocaleString("en-IN")}</strong>
            </div>
          </div>

          <div className="payment-success-actions">
            <button
              className="primary btn-large"
              onClick={() => onGo("pass", event.id)}
            >
              🎟️ View Your Entry Pass
            </button>
            <button
              className="secondary btn-large"
              onClick={() => onGo("room", event.id)}
            >
              💬 Enter Circle Room
            </button>
            <button
              className="text-button"
              onClick={() => onGo("plans")}
            >
              Go to My Gatherings →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // MAIN CHECKOUT SCREEN
  // ----------------------------------------------------
  return (
    <div className="payment-page">
      {/* Top Header / Breadcrumb */}
      <div className="payment-top-bar">
        <button
          className="text-button back-link"
          onClick={() => (onBack ? onBack() : onGo("event", event.id))}
        >
          ← Back to Gathering Details
        </button>
        <div className="secure-badge">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0110 0v4" />
          </svg>
          <span>256-Bit Encrypted Checkout</span>
        </div>
      </div>

      <div className="payment-grid">
        {/* Left Column: Payment Form */}
        <div className="payment-left-col">
          <section className="payment-section">
            <p className="eyebrow">STEP 1 OF 2 · ATTENDEE DETAILS</p>
            <h1 className="payment-title">Confirm Your Spot</h1>

            <div className="attendee-card">
              <MehfilAvatar
                name={profile?.name || user}
                avatarConfig={profile?.avatar}
                size={44}
              />
              <div className="attendee-info">
                <strong>{profile?.name || "Guest Attendee"}</strong>
                <span>
                  {profile?.phone ? `+91 ${profile.phone}` : "Phone registered"} ·{" "}
                  {profile?.email || "Email on file"}
                </span>
              </div>
              <span className="attendee-verified-badge">✓ Profile Active</span>
            </div>

            {/* Note & Gender declaration */}
            <div className="checkout-note-group">
              <label htmlFor="checkout-gender">
                Gender <small>(helps the host maintain community balance)</small>
              </label>
              <select
                id="checkout-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="checkout-input"
              >
                <option value="prefer_not_to_say">Prefer not to say</option>
                <option value="female">Woman / Female</option>
                <option value="male">Man / Male</option>
                <option value="non_binary">Non-binary</option>
              </select>

              <label htmlFor="checkout-note" style={{ marginTop: "1rem" }}>
                Say hello to the host <small>(optional introduction)</small>
              </label>
              <textarea
                id="checkout-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="What excites you about this gathering? Say a brief hi..."
                className="checkout-textarea"
                rows={2}
              />
            </div>
          </section>

          {/* Payment Method Selector */}
          <section className="payment-section" style={{ marginTop: "2rem" }}>
            <p className="eyebrow">STEP 2 OF 2 · PAYMENT METHOD</p>
            <h2>Choose How to Pay</h2>

            {errorNotice && (
              <div className="payment-error-banner" role="alert">
                ⚠️ {errorNotice}
              </div>
            )}

            <form onSubmit={handlePaySubmit}>
              <div className="payment-method-selector">
                {/* 1. UPI */}
                <label
                  className={`payment-method-card ${method === "upi" ? "active" : ""}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="upi"
                    checked={method === "upi"}
                    onChange={() => setMethod("upi")}
                  />
                  <div className="method-label-content">
                    <div className="method-header">
                      <strong>Instant UPI</strong>
                      <span className="badge-fastest">Fastest · 0 Fees</span>
                    </div>
                    <p>Google Pay, PhonePe, Paytm, or scan QR code</p>
                  </div>
                </label>

                {method === "upi" && (
                  <div className="method-detail-box">
                    <div className="upi-options-tabs">
                      <button
                        type="button"
                        className={`upi-tab ${upiOption === "gpay" ? "active" : ""}`}
                        onClick={() => setUpiOption("gpay")}
                      >
                        Google Pay
                      </button>
                      <button
                        type="button"
                        className={`upi-tab ${upiOption === "phonepe" ? "active" : ""}`}
                        onClick={() => setUpiOption("phonepe")}
                      >
                        PhonePe
                      </button>
                      <button
                        type="button"
                        className={`upi-tab ${upiOption === "paytm" ? "active" : ""}`}
                        onClick={() => setUpiOption("paytm")}
                      >
                        Paytm
                      </button>
                      <button
                        type="button"
                        className={`upi-tab ${upiOption === "custom" ? "active" : ""}`}
                        onClick={() => setUpiOption("custom")}
                      >
                        UPI ID
                      </button>
                      <button
                        type="button"
                        className={`upi-tab ${upiOption === "qr" ? "active" : ""}`}
                        onClick={() => setUpiOption("qr")}
                      >
                        Scan QR
                      </button>
                    </div>

                    {upiOption === "custom" && (
                      <div className="custom-upi-box">
                        <label htmlFor="custom-upi-id">Enter your UPI ID / VPA</label>
                        <div className="input-with-button">
                          <input
                            id="custom-upi-id"
                            type="text"
                            placeholder="username@okhdfcbank"
                            value={customUpi}
                            onChange={(e) => setCustomUpi(e.target.value)}
                            className="checkout-input"
                          />
                          <span className="upi-verify-tag">
                            {customUpi.includes("@") ? "✓ Verified" : "Enter @"}
                          </span>
                        </div>
                        <div className="upi-chips">
                          {["@okhdfcbank", "@okaxis", "@ybl", "@paytm"].map((handle) => (
                            <button
                              key={handle}
                              type="button"
                              className="upi-chip"
                              onClick={() => {
                                const base = customUpi.split("@")[0] || "user";
                                setCustomUpi(`${base}${handle}`);
                              }}
                            >
                              {handle}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {upiOption === "qr" && (
                      <div className="upi-qr-box">
                        <div className="qr-container">
                          {/* Aesthetic stylized QR mockup for UPI */}
                          <svg width="160" height="160" viewBox="0 0 100 100" fill="currentColor">
                            <rect width="32" height="32" x="8" y="8" rx="4" />
                            <rect width="18" height="18" x="15" y="15" fill="#fff" />
                            <rect width="8" height="8" x="20" y="20" fill="currentColor" />

                            <rect width="32" height="32" x="60" y="8" rx="4" />
                            <rect width="18" height="18" x="67" y="15" fill="#fff" />
                            <rect width="8" height="8" x="72" y="20" fill="currentColor" />

                            <rect width="32" height="32" x="8" y="60" rx="4" />
                            <rect width="18" height="18" x="15" y="67" fill="#fff" />
                            <rect width="8" height="8" x="20" y="72" fill="currentColor" />

                            <rect width="8" height="8" x="46" y="14" />
                            <rect width="8" height="8" x="46" y="28" />
                            <rect width="8" height="8" x="14" y="46" />
                            <rect width="8" height="8" x="28" y="46" />
                            <rect width="12" height="12" x="44" y="44" rx="2" />
                            <rect width="8" height="8" x="60" y="46" />
                            <rect width="8" height="8" x="76" y="46" />
                            <rect width="8" height="8" x="46" y="62" />
                            <rect width="8" height="8" x="46" y="78" />
                            <rect width="14" height="8" x="66" y="66" />
                            <rect width="8" height="14" x="78" y="74" />
                          </svg>
                        </div>
                        <p className="qr-caption">
                          Scan with Google Pay, PhonePe, Paytm, or BHIM to pay ₹{price}.
                        </p>
                      </div>
                    )}

                    {["gpay", "phonepe", "paytm"].includes(upiOption) && (
                      <p className="app-direct-hint">
                        👉 Clicking "Pay" will open your {upiOption.toUpperCase()} app directly for instant one-tap confirmation.
                      </p>
                    )}
                  </div>
                )}

                {/* 2. Credit / Debit Cards */}
                <label
                  className={`payment-method-card ${method === "card" ? "active" : ""}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="card"
                    checked={method === "card"}
                    onChange={() => setMethod("card")}
                  />
                  <div className="method-label-content">
                    <div className="method-header">
                      <strong>Credit / Debit Card</strong>
                      <span className="card-brands">Visa · Master · RuPay</span>
                    </div>
                    <p>All major Indian cards supported with 3D Secure OTP</p>
                  </div>
                </label>

                {method === "card" && (
                  <div className="method-detail-box">
                    <div className="card-form-grid">
                      <div className="grid-full">
                        <label htmlFor="card-number">Card Number</label>
                        <input
                          id="card-number"
                          type="text"
                          placeholder="4532 •••• •••• 8821"
                          value={cardNumber}
                          onChange={handleCardNumberChange}
                          maxLength={19}
                          className="checkout-input font-mono"
                        />
                      </div>
                      <div className="grid-half">
                        <label htmlFor="card-expiry">Expiry Date</label>
                        <input
                          id="card-expiry"
                          type="text"
                          placeholder="MM/YY"
                          value={cardExpiry}
                          onChange={handleExpiryChange}
                          maxLength={5}
                          className="checkout-input font-mono"
                        />
                      </div>
                      <div className="grid-half">
                        <label htmlFor="card-cvv">CVV</label>
                        <input
                          id="card-cvv"
                          type="password"
                          placeholder="•••"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                          maxLength={4}
                          className="checkout-input font-mono"
                        />
                      </div>
                      <div className="grid-full">
                        <label htmlFor="card-name">Cardholder Name</label>
                        <input
                          id="card-name"
                          type="text"
                          placeholder="Name as on card"
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          className="checkout-input"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Net Banking */}
                <label
                  className={`payment-method-card ${method === "netbanking" ? "active" : ""}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="netbanking"
                    checked={method === "netbanking"}
                    onChange={() => setMethod("netbanking")}
                  />
                  <div className="method-label-content">
                    <div className="method-header">
                      <strong>Net Banking</strong>
                    </div>
                    <p>Direct bank transfer via HDFC, ICICI, SBI, Axis, Kotak</p>
                  </div>
                </label>

                {method === "netbanking" && (
                  <div className="method-detail-box">
                    <label>Select Your Bank</label>
                    <div className="bank-pill-grid">
                      {POPULAR_BANKS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`bank-pill ${selectedBank === b.id ? "active" : ""}`}
                          onClick={() => setSelectedBank(b.id)}
                        >
                          <strong>{b.short}</strong>
                          <small>{b.name}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Pay at Venue */}
                <label
                  className={`payment-method-card ${method === "venue" ? "active" : ""}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="venue"
                    checked={method === "venue"}
                    onChange={() => setMethod("venue")}
                  />
                  <div className="method-label-content">
                    <div className="method-header">
                      <strong>Pay at Venue</strong>
                      <span className="badge-venue">Cash or UPI to Host</span>
                    </div>
                    <p>Pay ₹{price} in-person when you arrive at the gathering</p>
                  </div>
                </label>
              </div>

              {/* Submit CTA */}
              <div className="payment-cta-container">
                <button
                  type="submit"
                  className="primary btn-large btn-pay-submit"
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <span className="spinner-text">
                      <span className="spinner-circle"></span>
                      Authorizing with {method.toUpperCase()}...
                    </span>
                  ) : method === "venue" ? (
                    `Reserve Spot · Pay ₹${price} at Venue`
                  ) : (
                    `Pay ₹${price} & Confirm Spot →`
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* Guarantee Strip */}
          <div className="guarantee-box">
            <div className="guarantee-icon">🛡️</div>
            <div>
              <strong>100% Mehfil Gathering Guarantee</strong>
              <p>
                If the host cancels, you get a full refund instantly. You can also cancel up to 24 hours before the gathering starts.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Order Summary */}
        <aside className="payment-right-col">
          <div className="order-summary-card">
            <div className="order-header">
              <h3>Order Summary</h3>
              <span className="badge-item-count">1 Spot</span>
            </div>

            {/* Event Mini Card */}
            <div className="mini-event-card">
              <div className="mini-art">
                <Art kind={event.symbol} event={event} />
              </div>
              <div className="mini-event-info">
                <span className="category-pill">{event.category}</span>
                <h4>{event.title}</h4>
                <p className="mini-event-time">
                  📅 {dateLabel(event.date)} · {timeLabel(event.time)} IST
                </p>
                <p className="mini-event-area">
                  📍 {event.area}{event.city ? `, ${event.city}` : ""}
                </p>
              </div>
            </div>

            {/* Host Details */}
            <div className="mini-host-row">
              <MehfilAvatar
                name={event.host}
                size={32}
              />
              <div>
                <span>Host</span>
                <strong>{event.host} · Identity Verified ✓</strong>
              </div>
            </div>

            {/* Inclusions */}
            {event.includes && (
              <div className="inclusions-row">
                <span className="inclusions-title">What's Included:</span>
                <p>{event.includes}</p>
              </div>
            )}

            {/* Price Breakdown */}
            <div className="price-breakdown-table">
              <div className="breakdown-row">
                <span>Gathering Pass (1 Person)</span>
                <span>₹{price.toLocaleString("en-IN")}</span>
              </div>
              <div className="breakdown-row">
                <span>Mehfil Community Fee</span>
                <span className="free-tag">₹0 (Free Promo)</span>
              </div>
              <div className="breakdown-row">
                <span>Taxes &amp; GST</span>
                <span>Included</span>
              </div>
              <hr className="divider" />
              <div className="breakdown-row breakdown-row--total">
                <strong>Total Amount</strong>
                <strong className="total-amount">₹{price.toLocaleString("en-IN")}</strong>
              </div>
            </div>

            <div className="trust-badges">
              <span>🔒 Bank Grade Security</span>
              <span>⚡ Instant Ticket Issuance</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

