"use client";

import React from "react";
import type { State, Profile } from "@/types";
import type { Point } from "@/types/location";

export interface HeaderProps {
  city: string;
  position: Point | null;
  locationStatus: string;
  onChooseCity: (city: string) => void;
  onLocate: () => void;
  displayView: string;
  mode: string;
  profile?: Profile | null;
  hostAllowed?: boolean;
  user: string;
  state: State;
  notice: string | null;
  onDismissNotice: () => void;
  onGo: (view: string, eventId?: string) => void;
  onSwitchMode: () => void;
}

export default function Header({
  notice,
  onDismissNotice,
}: HeaderProps) {
  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </a>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button
            aria-label="Dismiss notification"
            onClick={onDismissNotice}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
