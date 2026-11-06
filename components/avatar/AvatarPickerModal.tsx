"use client";

import React, { useState, useRef } from "react";
import MehfilAvatar from "./MehfilAvatar";
import { isUploadedPhoto } from "@/lib/avatar";

export interface AvatarPickerModalProps {
  isOpen: boolean;
  currentAvatar?: string | null;
  userName: string;
  onSave: (avatarUrl: string) => void;
  onClose: () => void;
}

export default function AvatarPickerModal({
  isOpen,
  currentAvatar,
  userName,
  onSave,
  onClose,
}: AvatarPickerModalProps) {
  const [previewAvatar, setPreviewAvatar] = useState<string>(currentAvatar || "");
  const [errorNotice, setErrorNotice] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorNotice("");
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorNotice("Please select an image file (PNG, JPG, WebP)");
      return;
    }

    // 4MB limit check
    if (file.size > 4 * 1024 * 1024) {
      setErrorNotice("Image must be smaller than 4MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === "string") {
        setPreviewAvatar(event.target.result);
      }
    };
    reader.onerror = () => {
      setErrorNotice("Failed to load image file");
    };
    reader.readAsDataURL(file);
  };

  const handleUseIdenticon = () => {
    setPreviewAvatar("");
    setErrorNotice("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSave = () => {
    onSave(previewAvatar);
    onClose();
  };

  const isCustomPhoto = isUploadedPhoto(previewAvatar);

  return (
    <div className="avatar-modal-overlay" onClick={onClose}>
      <div
        className="avatar-modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="avatar-modal-title"
      >
        <button
          className="avatar-modal-close-btn"
          onClick={onClose}
          aria-label="Close modal"
        >
          ✕
        </button>

        <div className="avatar-modal-header">
          <p className="eyebrow">PROFILE DOSSIER · AVATAR &amp; PHOTO</p>
          <h2 id="avatar-modal-title">Customize Profile Picture</h2>
          <p className="avatar-modal-sub">
            Your unique GitHub-style identicon is generated automatically, or you can upload your personal photo.
          </p>
        </div>

        {/* Live Preview */}
        <div className="avatar-preview-section">
          <div className="avatar-preview-ring">
            <MehfilAvatar
              name={userName}
              avatarConfig={previewAvatar}
              size={120}
            />
          </div>
          <span className="avatar-type-pill">
            {isCustomPhoto ? "📷 Custom Photo Uploaded" : "👾 GitHub-Style Identicon"}
          </span>
        </div>

        {errorNotice && (
          <div className="avatar-error-banner" role="alert">
            ⚠️ {errorNotice}
          </div>
        )}

        {/* Action Controls */}
        <div className="avatar-controls-box">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            style={{ display: "none" }}
            id="avatar-photo-upload"
          />

          <button
            type="button"
            className="primary btn-upload-photo"
            onClick={() => fileInputRef.current?.click()}
          >
            📁 Upload Photo from Device
          </button>

          {isCustomPhoto && (
            <button
              type="button"
              className="secondary btn-identicon-revert"
              onClick={handleUseIdenticon}
            >
              🔄 Revert to GitHub Identicon
            </button>
          )}

          <div className="identicon-note-card">
            <strong>How the Identicon Works</strong>
            <p>
              Like GitHub, Mehfil creates a distinctive 5x5 symmetrical pixel pattern and unique color palette generated directly from your name or ID.
            </p>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="avatar-modal-footer">
          <button type="button" className="text-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary btn-save-avatar"
            onClick={handleSave}
          >
            Save Profile Picture
          </button>
        </div>
      </div>
    </div>
  );
}
