"use client";

import React, { useMemo } from "react";
import {
  generateGitHubIdenticon,
  isUploadedPhoto,
  type GitHubIdenticonData,
} from "@/lib/avatar";

export interface MehfilAvatarProps {
  name?: string;
  avatarConfig?: string | null;
  size?: number | string;
  shape?: "circle" | "rounded";
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  onClick?: () => void;
}

export default function MehfilAvatar({
  name = "Mehfil",
  avatarConfig,
  size = 40,
  shape = "circle",
  className = "",
  style,
  title,
  onClick,
}: MehfilAvatarProps) {
  const dimension = typeof size === "number" ? `${size}px` : size;
  const borderRadius = shape === "circle" ? "50%" : "8px";

  const hasPhoto = isUploadedPhoto(avatarConfig);

  const identicon: GitHubIdenticonData = useMemo(() => {
    return generateGitHubIdenticon(name);
  }, [name]);

  if (hasPhoto && avatarConfig) {
    return (
      <div
        className={`mehfil-avatar-wrapper ${className} ${onClick ? "is-clickable" : ""}`}
        style={{
          width: dimension,
          height: dimension,
          minWidth: dimension,
          minHeight: dimension,
          borderRadius,
          overflow: "hidden",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          backgroundColor: "#f3f4f6",
          cursor: onClick ? "pointer" : "default",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.08)",
          border: "1px solid rgba(0, 0, 0, 0.06)",
          ...style,
        }}
        title={title || name}
        onClick={onClick}
      >
        <img
          src={avatarConfig}
          alt={title || name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </div>
    );
  }

  // GitHub 5x5 Identicon SVG
  const { grid, color, bgColor } = identicon;
  const cellSize = 14;
  const padding = 15; // 15 + 14*5 + 15 = 100

  return (
    <div
      className={`mehfil-avatar-wrapper ${className} ${onClick ? "is-clickable" : ""}`}
      style={{
        width: dimension,
        height: dimension,
        minWidth: dimension,
        minHeight: dimension,
        borderRadius,
        overflow: "hidden",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        backgroundColor: bgColor,
        cursor: onClick ? "pointer" : "default",
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.08)",
        border: "1px solid rgba(0, 0, 0, 0.06)",
        ...style,
      }}
      title={title || `${name} (Identicon)`}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
      >
        <rect width="100" height="100" fill={bgColor} />
        <g transform={`translate(${padding}, ${padding})`}>
          {grid.map((row, r) =>
            row.map((active, c) =>
              active ? (
                <rect
                  key={`${r}-${c}`}
                  x={c * cellSize}
                  y={r * cellSize}
                  width={cellSize}
                  height={cellSize}
                  fill={color}
                />
              ) : null,
            ),
          )}
        </g>
      </svg>
    </div>
  );
}
