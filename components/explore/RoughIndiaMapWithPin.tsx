"use client";

import React, { useEffect, useMemo, useState } from "react";
import rough from "roughjs";

export interface ActiveLocation {
  name: string;
  state: string;
  lon: number;
  lat: number;
}

export interface RoughIndiaMapWithPinProps {
  width?: number;
  height?: number;
  geojsonUrl?: string;
  activeLocation?: ActiveLocation | null;
}

// ---- style table: family index + 's' (solid) or 'h' (hatched pastel) ----
const FAMILIES = [
  { solid: "#2b4fd8", pastel: "#dbe2fb", hatch: "#93a3ec" }, // 0 blue
  { solid: "#169b47", pastel: "#dcf2e2", hatch: "#8fd0a6" }, // 1 green
  { solid: "#ef9c1a", pastel: "#fdf0d7", hatch: "#ecc27e" }, // 2 orange
  { solid: "#8b4de0", pastel: "#ecdefa", hatch: "#c0a0ea" }, // 3 purple
  { solid: "#1fb6c1", pastel: "#d9f4f6", hatch: "#8ed9de" }, // 4 teal
  { solid: "#e0459a", pastel: "#fce0ef", hatch: "#efa0cb" }, // 5 pink
  { solid: "#e0492f", pastel: "#fbe3dd", hatch: "#eda295" }, // 6 red
  { solid: "#7a5230", pastel: "#efe6dc", hatch: "#c4a98d" }, // 7 brown
  { solid: "#556070", pastel: "#e8ebef", hatch: "#aab3bf" }, // 8 gray
];

// neighbors never share a family
const STYLE: Record<string, [number, "s" | "h"]> = {
  "LADAKH": [8, "h"],
  "JAMMU AND KASHMIR": [2, "s"],
  "PUNJAB": [5, "h"],
  "HIMACHAL PRADESH": [1, "s"],
  "UTTARAKHAND": [4, "h"],
  "HARYANA": [3, "h"],
  "DELHI": [6, "s"],
  "CHANDIGARH": [0, "s"],
  "RAJASTHAN": [4, "h"],
  "UTTAR PRADESH": [1, "s"],
  "BIHAR": [3, "s"],
  "JHARKHAND": [5, "h"],
  "WEST BENGAL": [6, "s"],
  "SIKKIM": [4, "h"],
  "ASSAM": [2, "s"],
  "ARUNACHAL PRADESH": [5, "h"],
  "NAGALAND": [3, "s"],
  "MANIPUR": [8, "h"],
  "MIZORAM": [6, "s"],
  "TRIPURA": [4, "h"],
  "MEGHALAYA": [1, "s"],
  "MADHYA PRADESH": [5, "h"],
  "CHHATTISGARH": [3, "s"],
  "GUJARAT": [3, "h"],
  "MAHARASHTRA": [8, "h"],
  "GOA": [2, "s"],
  "KARNATAKA": [0, "s"],
  "TELANGANA": [4, "h"],
  "ANDHRA PRADESH": [2, "s"],
  "ODISHA": [1, "s"],
  "TAMIL NADU": [5, "h"],
  "KERALA": [3, "s"],
  "PUDUCHERRY": [0, "s"],
  "LAKSHADWEEP": [3, "s"],
  "ANDAMAN AND NICOBAR ISLANDS": [4, "h"],
  "DNH AND DD": [5, "h"],
};

const seedOf = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) + 1;
};

const merc = ([lon, lat]: [number, number]): [number, number] => {
  const lam = (lon * Math.PI) / 180;
  const phi = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [lam, Math.log(Math.tan(Math.PI / 4 + phi / 2))];
};

interface PathItem {
  d: string;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
}

// Module-level caches so parsing and roughjs generation only runs once across renders
let cachedGeoJson: any = null;
let cachedComputed: {
  els: PathItem[];
  project: (c: [number, number]) => [number, number];
} | null = null;

function computePathsAndProject(fc: any, W: number, H: number, PAD: number) {
  if (cachedComputed) return cachedComputed;

  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const scan = (c: any) => {
    if (typeof c[0] === "number") {
      const [x, y] = merc(c as [number, number]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    } else {
      c.forEach(scan);
    }
  };
  fc.features.forEach((f: any) => scan(f.geometry.coordinates));

  const k = Math.min((W - 2 * PAD) / (x1 - x0), (H - 2 * PAD) / (y1 - y0));
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const project = (c: [number, number]): [number, number] => {
    const [x, y] = merc(c);
    return [(x - cx) * k + W / 2, (cy - y) * k + H / 2];
  };

  const gen = rough.generator();
  const els: PathItem[] = [];
  for (const f of fc.features) {
    const name = f.properties.ST;
    const st = STYLE[name] || [0, "h"];
    const fam = FAMILIES[st[0]];
    const solid = st[1] === "s";
    const seed = seedOf(name);
    const polys =
      f.geometry.type === "Polygon"
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;

    for (const poly of polys) {
      const ring = poly[0].map((pt: [number, number]) => project(pt));
      if (ring.length < 3) continue;
      const base = {
        roughness: 1.1,
        bowing: 0.8,
        seed,
        stroke: "#222",
        strokeWidth: 1.1,
      };

      if (solid) {
        els.push(
          ...gen.toPaths(
            gen.polygon(ring, { ...base, fill: fam.solid, fillStyle: "solid" }),
          ),
        );
      } else {
        els.push(
          ...gen.toPaths(
            gen.polygon(ring, {
              ...base,
              stroke: "none",
              fill: fam.pastel,
              fillStyle: "solid",
            }),
          ),
        );
        els.push(
          ...gen.toPaths(
            gen.polygon(ring, {
              ...base,
              fill: fam.hatch,
              fillStyle: "hachure",
              hachureGap: 4.5,
              fillWeight: 1,
            }),
          ),
        );
      }
    }
  }

  cachedComputed = { els, project };
  return cachedComputed;
}

export default function RoughIndiaMapWithPin({
  width = 900,
  height = 900,
  geojsonUrl = "/india-states.geojson",
  activeLocation = {
    name: "Pune",
    state: "MAHARASHTRA",
    lon: 73.7997,
    lat: 18.6298,
  },
}: RoughIndiaMapWithPinProps) {
  const [fc, setFc] = useState<any>(cachedGeoJson);

  useEffect(() => {
    if (cachedGeoJson) return;
    let isMounted = true;
    fetch(geojsonUrl)
      .then((r) => r.json())
      .then((data) => {
        cachedGeoJson = data;
        if (isMounted) setFc(data);
      })
      .catch((err) => {
        console.error("Error loading India GeoJSON:", err);
      });
    return () => {
      isMounted = false;
    };
  }, [geojsonUrl]);

  const { els, project } = useMemo(() => {
    if (!fc) return { els: [], project: () => [450, 450] as [number, number] };
    const PAD = 40;
    return computePathsAndProject(fc, width, height, PAD);
  }, [fc, width, height]);

  if (!fc) {
    return (
      <div
        className="rough-india-map-loading"
        style={{
          perspective: "1150px",
          width: "100%",
          maxWidth: width,
          aspectRatio: "1 / 1",
          pointerEvents: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        aria-hidden="true"
      >
        <div
          style={{
            width: "85%",
            height: "85%",
            borderRadius: "16px",
            background: "rgba(32, 27, 23, 0.03)",
            border: "1.5px dashed rgba(32, 27, 23, 0.18)",
          }}
        />
      </div>
    );
  }

  // Project active location [lon, lat] -> percentage position + dynamic 3D slant angles
  const pinPos = activeLocation
    ? project([activeLocation.lon, activeLocation.lat])
    : null;
  const leftPct = pinPos ? (pinPos[0] / width) * 100 : 50;
  const topPct = pinPos ? (pinPos[1] / height) * 100 : 50;

  // Dynamic 3D slant according to selected location
  const normX = (leftPct - 50) / 38;
  const normY = (topPct - 50) / 38;
  const rx = 34 - normY * 7;
  const ry = normX * 13;
  const rz = -normX * 6;

  return (
    <div
      className="rough-india-map-wrap"
      style={{
        perspective: "1150px",
        width: "100%",
        maxWidth: width,
        aspectRatio: "1 / 1",
        pointerEvents: "none", // Map is not interactable for now as requested
        userSelect: "none",
      }}
      role="img"
      aria-label={
        activeLocation
          ? `Hand-drawn map of India showing selected location: ${activeLocation.name}`
          : "Hand-drawn map of India"
      }
    >
      <div
        className="rough-india-map-tilt"
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          transformStyle: "preserve-3d",
          transform: `rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(0.94)`,
          transition: "transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: "100%",
            height: "100%",
            display: "block",
            pointerEvents: "none",
          }}
        >
          <rect width={width} height={height} fill="white" />
          {els.map((p, i) => (
            <path
              key={i}
              d={p.d}
              stroke={p.stroke || "none"}
              strokeWidth={p.strokeWidth || 1}
              fill={p.fill || "none"}
            />
          ))}
        </svg>

        {activeLocation && (
          <div
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transition:
                "left 0.35s cubic-bezier(0.22, 1, 0.36, 1), top 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
              pointerEvents: "none",
              zIndex: 20,
            }}
          >
            {/* Floating Location Card */}
            <div
              className="rough-india-map-card"
              style={{
                position: "absolute",
                left: "50%",
                bottom: "88px",
                transform: "translateX(-50%)",
                background: "#fff",
                border: "2px solid #18181b",
                boxShadow: "4px 4px 0 #18181b",
                borderRadius: "12px",
                padding: "8px 13px",
                whiteSpace: "nowrap",
                fontFamily:
                  "var(--font-sans, system-ui, -apple-system, sans-serif)",
                zIndex: 25,
              }}
            >
              <div
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  color: "#169b47",
                  letterSpacing: "0.06em",
                  fontFamily: "var(--font-mono, monospace)",
                }}
              >
                SELECTED LOCATION
              </div>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: "#18181b",
                  lineHeight: 1.2,
                }}
              >
                {activeLocation.name}
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: "#52525b",
                  marginTop: 1,
                }}
              >
                {activeLocation.state} · {activeLocation.lat.toFixed(2)}°N,{" "}
                {activeLocation.lon.toFixed(2)}°E
              </div>
            </div>

            {/* Teardrop Map Pin (counter-rotated to stand upright in 3D) */}
            <svg
              width="32"
              height="40"
              viewBox="0 0 34 42"
              style={{
                transform: `translate(-50%, -100%) rotateZ(${-rz}deg) rotateY(${-ry}deg) rotateX(${-rx * 0.88}deg)`,
                transformOrigin: "50% 100%",
                transition: "transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)",
                filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.22))",
              }}
            >
              <path
                d="M17 2C9.3 2 3 8.3 3 16c0 9.8 14 22.5 14 22.5S31 25.8 31 16c0-7.7-6.3-14-14-14z"
                fill="#e0492f"
                stroke="#18181b"
                strokeWidth="2.4"
              />
              <circle
                cx="17"
                cy="15.5"
                r="5.5"
                fill="#fff"
                stroke="#18181b"
                strokeWidth="2"
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
