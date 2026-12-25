"use client";

import { useEffect, useRef, useState } from "react";
import type { Point } from "@/types/location";
import { mapsLink } from "./VenueMap";

const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || "";
const INDIA = { lat: 22.5, lng: 79 };

type Google = any; // The Maps script brings its own globals; keep this file free of a types dependency.
let loader: Promise<Google> | null = null;
/** Google rejects a bad key only after the map has started drawing, so open pickers are told then. */
let keyRejected = false;
const onKeyRejected = new Set<() => void>();

/** Loads the Maps JavaScript API once, only when a host opens the venue step. */
function loadGoogleMaps(): Promise<Google> {
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    const w = window as any;
    if (w.google?.maps?.importLibrary) return resolve(w.google.maps);
    w.__mehfilMapsReady = () => resolve(w.google.maps);
    // Google calls this when the key is invalid or not allowed for this site.
    w.gm_authFailure = () => {
      keyRejected = true;
      onKeyRejected.forEach((notify) => notify());
      reject(new Error("auth"));
    };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&loading=async&region=IN&language=en&callback=__mehfilMapsReady`;
    script.async = true;
    script.onerror = () => { loader = null; script.remove(); reject(new Error("network")); };
    document.head.appendChild(script);
  });
  return loader;
}

const round = (n: number) => Number(n.toFixed(6));

type Props = {
  value: Point | null;
  onChange: (pin: Point | null) => void;
  /** The address, neighbourhood and city typed so far, used to find the spot and to centre the map. */
  address: string;
  city: string;
};

/**
 * The host moves the map under a fixed pin (or taps the map) to mark the venue. Buttons offer the
 * same without a pointer: find the typed address, or use the device's location.
 */
export default function LocationPicker({ value, onChange, address, city }: Props) {
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<Google>(null);
  const geocoder = useRef<Google>(null);
  const [mapState, setMapState] = useState<"off" | "loading" | "ready" | "failed">(MAPS_KEY ? "loading" : "off");
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const [finding, setFinding] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!MAPS_KEY) return;
    if (keyRejected) { setMapState("failed"); return; }
    let cancelled = false;
    const rejected = () => { if (!cancelled) setMapState("failed"); };
    onKeyRejected.add(rejected);
    (async () => {
      try {
        const maps = await loadGoogleMaps();
        const [{ Map }, { Geocoder }] = await Promise.all([maps.importLibrary("maps"), maps.importLibrary("geocoding")]);
        if (cancelled || keyRejected || !mapEl.current) return;
        geocoder.current = new Geocoder();
        const start = value ? { lat: value.latitude, lng: value.longitude } : INDIA;
        const instance = new Map(mapEl.current, {
          center: start, zoom: value ? 17 : 5, gestureHandling: "greedy", clickableIcons: false,
          disableDefaultUI: true, zoomControl: true, fullscreenControl: true,
        });
        map.current = instance;
        const commit = () => {
          const c = instance.getCenter();
          if (c) onChangeRef.current({ latitude: round(c.lat()), longitude: round(c.lng()) });
        };
        instance.addListener("dragend", commit);
        instance.addListener("click", (e: any) => { if (e.latLng) { instance.panTo(e.latLng); onChangeRef.current({ latitude: round(e.latLng.lat()), longitude: round(e.latLng.lng()) }); } });
        setMapState("ready");
        // No pin yet: start over the city, without placing a pin.
        if (!value && city.trim()) {
          geocoder.current.geocode({ address: `${city}, India`, region: "in" })
            .then(({ results }: any) => { if (!cancelled && results[0]) { instance.setCenter(results[0].geometry.location); instance.setZoom(12); } })
            .catch(() => { /* Stay on the country view. */ });
        }
      } catch {
        if (!cancelled) setMapState("failed");
      }
    })();
    return () => { cancelled = true; onKeyRejected.delete(rejected); };
    // The map is created once; later pin changes move it explicitly below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveTo = (pin: Point, zoom = 17) => {
    onChange(pin);
    if (map.current) { map.current.setCenter({ lat: pin.latitude, lng: pin.longitude }); map.current.setZoom(zoom); }
  };

  const findAddress = async () => {
    if (!geocoder.current || !address.trim()) { setMessage("Type the exact address above first."); return; }
    setFinding(true);
    setMessage("");
    try {
      const { results } = await geocoder.current.geocode({ address: `${address}, India`, region: "in" });
      const location = results[0]?.geometry.location;
      if (!location) throw new Error("none");
      moveTo({ latitude: round(location.lat()), longitude: round(location.lng()) });
      setMessage("Found it. Check the pin and move the map if it's slightly off.");
    } catch {
      setMessage("We couldn't find that address. Move the map so the pin sits on the venue instead.");
    } finally { setFinding(false); }
  };

  const useMyLocation = () => {
    if (!("geolocation" in navigator) || !window.isSecureContext) {
      setMessage("Your browser can't share your location here. Move the map to the venue instead.");
      return;
    }
    setLocating(true);
    setMessage("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        moveTo({ latitude: round(position.coords.latitude), longitude: round(position.coords.longitude) });
        setMessage(`Pinned your current location (accurate to about ${Math.max(5, Math.round(position.coords.accuracy))} m). Use this only if you're at the venue.`);
      },
      (error) => {
        setLocating(false);
        setMessage(error.code === error.PERMISSION_DENIED
          ? "Location access is blocked. Allow it in your browser settings, or move the map to the venue."
          : "Your location couldn't be found. Try again, or move the map to the venue.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  return <div className="live-location" role="group" aria-labelledby="listing-pin-label" aria-describedby="listing-pin-hint">
    <span className="live-field-label" id="listing-pin-label">Map pin <span className="live-optional">(optional)</span></span>
    <p className="live-field-hint" id="listing-pin-hint">Private, like the address. Confirmed guests get directions to this spot on the day.</p>
    {MAPS_KEY && mapState !== "failed" && <div className="live-location-map">
      <div ref={mapEl} className="live-location-canvas" role="application" aria-label="Map. Drag or tap to move the venue pin." />
      {mapState === "ready" && <svg className="live-location-pin" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31s10-11.3 10-19A10 10 0 0 0 2 12c0 7.7 10 19 10 19Z" /><circle cx="12" cy="12" r="3.6" /></svg>}
      {mapState === "loading" && <p className="live-location-loading" role="status">Loading map…</p>}
    </div>}
    {mapState === "failed" && <p className="live-hint" role="status">The map couldn&apos;t load. You can still pin your current location.</p>}
    <div className="live-location-actions">
      {mapState === "ready" && <button type="button" className="secondary" onClick={() => void findAddress()} disabled={finding} aria-busy={finding || undefined}>{finding ? "Finding…" : "Find the address on the map"}</button>}
      <button type="button" className="secondary" onClick={useMyLocation} disabled={locating} aria-busy={locating || undefined}>{locating ? "Locating…" : "Use my current location"}</button>
      {value && <button type="button" className="live-link-button" onClick={() => { onChange(null); setMessage("Pin removed."); }}>Remove pin</button>}
    </div>
    <p className="live-location-status" role="status">
      {message && <>{message} </>}
      {value
        ? <>Pin set · <a href={mapsLink(value)} target="_blank" rel="noopener noreferrer">check it in Google Maps<span className="live-sr-only"> (opens in a new tab)</span></a></>
        : mapState === "ready" ? "No pin yet. Drag the map so the pin sits on the venue." : !message ? "No pin yet." : ""}
    </p>
  </div>;
}
