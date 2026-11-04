"use client";
import { useEffect, useId, useRef, useState } from "react";
import { findCity, searchCities, cityValue } from "@/lib/cities";
function Pin() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
function Match({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.trim().toLowerCase());
  return !query.trim() || at < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.trim().length)}</mark>
      {text.slice(at + query.trim().length)}
    </>
  );
}
export default function CityPicker({
  label,
  value,
  onChange,
  required = false,
  name,
  placeholder = "All Indian cities",
  onLocate,
  locating = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  name?: string;
  placeholder?: string;
  onLocate?: () => void;
  locating?: boolean;
}) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState(""),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1);
  const matches = searchCities(query);
  const selected = findCity(value);
  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      input.current?.focus();
      const old = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = old;
      };
    }
    dialog.current?.close();
  }, [open]);
  useEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(`${id}-${active}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open, id]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function pick(city: (typeof matches)[number]) {
    onChange(cityValue(city));
    close();
  }
  return (
    <div className="city-picker">
      {name && <label htmlFor={`${id}-trigger`}>{label}</label>}
      <button
        type="button"
        id={`${id}-trigger`}
        ref={trigger}
        className="city-trigger"
        aria-label={`Choose ${label.toLowerCase()}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setActive(-1);
          setOpen(true);
        }}
      >
        <Pin />
        <span>
          <strong>{selected?.name || placeholder}</strong>
          <small>
            {selected?.state ||
              (name ? "Select a city in India" : "Find gatherings near you")}
          </small>
        </span>
        <span className="city-chevron" aria-hidden="true">
          ⌄
        </span>
      </button>
      {name && (
        <input
          className="sr"
          tabIndex={-1}
          aria-label={`${label} selection`}
          name={name}
          value={value}
          required={required}
          onChange={() => {}}
          onInvalid={() => setOpen(true)}
        />
      )}
      <dialog
        ref={dialog}
        className="city-dialog"
        aria-labelledby={`${id}-heading`}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <div className="city-sheet">
          <div className="city-sheet-heading">
            <div>
              <h2 id={`${id}-heading`}>Choose your city</h2>
              <p>Gatherings across India</p>
            </div>
            <button
              type="button"
              className="city-close"
              aria-label="Close city picker"
              onClick={close}
            >
              ×
            </button>
          </div>
          <div className="city-search-field">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              ref={input}
              aria-label={label}
              role="combobox"
              aria-autocomplete="list"
              aria-controls={`${id}-list`}
              aria-expanded={open}
              aria-activedescendant={
                open && active >= 0 && matches[active]
                  ? `${id}-${active}`
                  : undefined
              }
              autoComplete="off"
              placeholder="Search city or state"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((n) => Math.min(n + 1, matches.length - 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((n) => Math.max(0, n - 1));
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (matches[Math.max(0, active)])
                    pick(matches[Math.max(0, active)]);
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  close();
                }
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear city search"
                onClick={() => {
                  setQuery("");
                  setActive(-1);
                  input.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>
          {onLocate && (
            <button
              type="button"
              className="city-location-action"
              disabled={locating}
              onClick={() => {
                close();
                onLocate();
              }}
            >
              <Pin />
              <span>
                {locating ? "Finding location…" : "Use my location"}
                <small>Find gatherings by distance</small>
              </span>
            </button>
          )}
          <p className="city-list-heading">
            {query ? "Search results" : "Popular cities"}
          </p>
          <div className="city-results">
            <ul
              id={`${id}-list`}
              role="listbox"
              aria-label={`${label} suggestions`}
            >
              {matches.map((city, index) => (
                <li
                  role="option"
                  tabIndex={-1}
                  id={`${id}-${index}`}
                  key={city.id}
                  aria-label={`${city.name} ${city.state}`}
                  aria-selected={index === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(city)}
                >
                  <Pin />
                  <span>
                    <strong>
                      <Match text={city.name} query={query} />
                    </strong>
                    <small>
                      <Match text={city.state} query={query} />
                      {cityValue(city).includes("[")
                        ? ` · ${city.latitude.toFixed(2)}°N, ${city.longitude.toFixed(2)}°E`
                        : ""}
                    </small>
                  </span>
                  {selected?.id === city.id && (
                    <span className="city-selected" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {!matches.length && (
              <p className="city-no-results" role="status">
                No Indian cities match. Try another spelling.
              </p>
            )}
          </div>
          <p className="city-attribution">
            City data:{" "}
            <a
              href="https://www.geonames.org/"
              target="_blank"
              rel="noreferrer"
            >
              GeoNames
            </a>
          </p>
        </div>
      </dialog>
    </div>
  );
}
