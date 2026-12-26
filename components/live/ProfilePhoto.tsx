"use client";

import { useState } from "react";
import type { Profile } from "@/types/auth";
import { liveRequest } from "@/lib/api/live";
import Avatar from "./Avatar";
import { useLive } from "./LiveContext";

const SIZE = 512;
const MAX_BYTES = 1024 * 1024;

/** Crops the photo to a centred square and shrinks it to 512 px in the browser, under 1 MB. */
async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(SIZE, side);
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.72, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("This photo is too large. Try another one.");
}

/** The profile photo: shown with your name to hosts, guests and in rooms. Saved straight away. */
export default function ProfilePhoto({ profile }: { profile: Profile }) {
  const { reload, showError, setNotice } = useLive();
  const [working, setWorking] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { showError(new Error("Use a JPEG, PNG or WebP photo.")); return; }
    setWorking(true);
    try {
      const body = new FormData();
      body.append("file", await preparePhoto(file), "photo.jpg");
      await liveRequest<Profile>("/uploads/avatar", { method: "POST", body });
      await reload();
      setNotice("Profile photo saved.");
    } catch (error) { showError(error); } finally { setWorking(false); }
  };

  const remove = async () => {
    setWorking(true);
    try {
      await liveRequest<Profile>("/uploads/avatar", { method: "DELETE" });
      await reload();
      setNotice("Profile photo removed.");
    } catch (error) { showError(error); } finally { setWorking(false); }
  };

  return <div className="live-photo-field" aria-busy={working || undefined}>
    <Avatar name={profile.name === "New member" ? "?" : profile.name} id={profile.id} src={profile.avatar} size="xl" />
    <div>
      <span className="live-field-label" id="profile-photo-label">Profile photo <span className="live-optional">(optional)</span></span>
      <p className="live-hint">Shown with your name on your profile, to hosts when you ask to join, and in gathering rooms. Anyone on Mehfil can see it.</p>
      <div className="live-photo-actions">
        <label className="secondary live-file-button">{working ? "Saving…" : profile.avatar ? "Change photo" : "Add a photo"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="live-sr-only" disabled={working}
            onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {profile.avatar && <button type="button" className="live-link-button" disabled={working} onClick={() => void remove()}>Remove</button>}
      </div>
    </div>
  </div>;
}
