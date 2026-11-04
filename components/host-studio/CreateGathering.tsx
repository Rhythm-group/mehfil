import React from "react";
import type { Event } from "@/types";
import CityPicker from "@/components/explore/CityPicker";
import PhotoUpload from "@/components/host-studio/PhotoUpload";

export interface CreateGatheringProps {
  categories: string[];
  user: string;
  createFormRef: React.RefObject<HTMLFormElement | null>;
  createPricing: string;
  createPrice: string;
  createIncludes: string;
  createPhoto: string;
  createCity: string;
  onSetCreatePricing: (pricing: string) => void;
  onSetCreatePrice: (price: string) => void;
  onSetCreateIncludes: (includes: string) => void;
  onSetCreatePhoto: (photo: string) => void;
  onSetCreateCity: (city: string) => void;
  onFormChange: (e: React.FormEvent<HTMLFormElement>) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onDiscardDraft: () => void;
  onGo: (view: string) => void;
}

export default function CreateGathering({
  categories,
  user,
  createFormRef,
  createPricing,
  createPrice,
  createIncludes,
  createPhoto,
  createCity,
  onSetCreatePricing,
  onSetCreatePrice,
  onSetCreateIncludes,
  onSetCreatePhoto,
  onSetCreateCity,
  onFormChange,
  onSubmit,
  onDiscardDraft,
  onGo,
}: CreateGatheringProps) {
  return (
    <>
      <button className="back" onClick={() => onGo("dashboard")}>
        ← Host studio
      </button>
      <section className="page-heading">
        <h1>Host a gathering.</h1>
        <p>Your plan, your price · Alcohol-free</p>
        <small>Your draft saves as you go on this device.</small>
      </section>
      <form
        className="create-form"
        ref={createFormRef}
        onChange={onFormChange}
        onSubmit={onSubmit}
      >
        <fieldset className="host-conditions">
          <legend>Entry price</legend>
          <label>
            Free or paid
            <select
              name="pricing"
              value={createPricing}
              onChange={(e) => onSetCreatePricing(e.target.value)}
            >
              <option value="free">Free</option>
              <option value="paid">Paid - host collects at venue</option>
            </select>
          </label>
          {createPricing === "paid" && (
            <>
              <label>
                Price per person (INR)
                <input
                  name="priceInr"
                  value={createPrice}
                  onChange={(e) => onSetCreatePrice(e.target.value)}
                  type="number"
                  min="1"
                  max="100000"
                  step="1"
                  required
                />
              </label>
              <label>
                What's included (optional)
                <textarea
                  name="includes"
                  maxLength={300}
                  value={createIncludes}
                  onChange={(e) => onSetCreateIncludes(e.target.value)}
                />
              </label>
            </>
          )}
          <small>
            No online payment is collected. Guests pay the host at the venue.
            Free gatherings have no entry charge.
          </small>
        </fieldset>

        <PhotoUpload
          key={user}
          value={createPhoto}
          onChange={onSetCreatePhoto}
        />
        <input type="hidden" name="photo" value={createPhoto} />

        <CityPicker
          label="Gathering city"
          name="city"
          required
          value={createCity}
          onChange={onSetCreateCity}
        />

        <label>
          Gathering name
          <input name="title" required maxLength={90} />
        </label>

        <div className="form-grid">
          <label>
            Category
            <select name="category">
              {categories.slice(1).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Neighbourhood
            <input
              name="area"
              required
              maxLength={60}
              placeholder="Neighbourhood"
            />
          </label>
          <label>
            Date
            <input type="date" name="date" min="2026-10-29" required />
          </label>
          <label>
            Capacity
            <input
              type="number"
              name="capacity"
              min={2}
              max={20}
              defaultValue={8}
              required
            />
          </label>
          <label>
            Starts (IST)
            <input type="time" name="time" required />
          </label>
          <label>
            Ends (IST)
            <input type="time" name="end" required />
          </label>
        </div>

        <label>
          The plan
          <textarea name="description" required maxLength={1200} />
        </label>
        <label>
          Meeting address
          <input
            name="address"
            required
            maxLength={150}
            placeholder="Enter the meeting place"
          />
        </label>

        <fieldset className="host-conditions">
          <legend>Who can join</legend>
          <label>
            Joining mode
            <select name="joinMode" defaultValue="approval">
              <option value="approval">Host approves</option>
              <option value="open">Open to all</option>
            </select>
          </label>
          <label>
            Age group
            <select name="minAge" defaultValue="0">
              <option value="0">All ages</option>
              <option value="18">18+ only</option>
              <option value="21">21+ only</option>
            </select>
          </label>
          <div className="form-grid">
            {[
              ["studentsOnly", "Students only"],
              ["womenOnly", "Women only"],
              ["profileRequired", "Completed profile required"],
              ["friendsWelcome", "Friends welcome"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <select name={name} defaultValue="no">
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </label>
            ))}
          </div>
          <label>
            Joining note <small>(optional)</small>
            <textarea
              name="conditionNote"
              maxLength={500}
              placeholder="Anything guests should know or respond to"
            />
          </label>
          <small>
            Age and eligibility are self-declared. A completed profile is not
            identity verification. Friends request their own places. Group size uses the capacity above.
          </small>
        </fieldset>

        <label>
          House rules
          <textarea name="rules" required maxLength={800} />
        </label>

        <div className="inline-actions">
          <button className="primary">Create locally</button>
          <button
            type="button"
            className="text-button"
            onClick={onDiscardDraft}
          >
            Discard draft
          </button>
        </div>
      </form>
    </>
  );
}
