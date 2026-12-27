"use client";

import { useState } from "react";
import type { Profile } from "@/types/auth";
import { liveRequest } from "@/lib/api/live";
import { Icon } from "./Art";
import Avatar from "./Avatar";
import { useLive } from "./LiveContext";

const SIZE = 512;
const MAX_BYTES = 1024 * 1024;

/** Crops the photo to a centred square and shrinks it to 512 px in the browser, under 1 MB. */
async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That photo couldn't be opened. Try another one."); });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(SIZE, side);
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = "#fff"; // Behind see-through images, which would otherwise turn black.
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.72, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("This photo is too large. Try another one.");
}

/** The photo and name at the top of the profile. The photo is shown with your name to hosts, guests and in rooms. Saved straight away. */
export default function ProfilePhoto({ profile }: { profile: Profile }) {
  const { reload, setNotice } = useLive();
  const [error, setError] = useState("");
  const showError = (problem: unknown) => setError(problem instanceof TypeError ? "We couldn't connect. Check your internet and try again." : (problem as Error)?.message || "That didn't work. Try again.");
  const [working, setWorking] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError("");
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
    setError("");
    setWorking(true);
    try {
      await liveRequest<Profile>("/uploads/avatar", { method: "DELETE" });
      await reload();
      setNotice("Profile photo removed.");
    } catch (error) { showError(error); } finally { setWorking(false); }
  };

  return <div className="pf-photo" aria-busy={working || undefined} style={{ "--letters": Math.max(...profile.name.split(/\s+/).map((word) => word.length), 1) } as React.CSSProperties}>
    <Avatar name={profile.name} id={profile.id} src={profile.avatar} size="xl" />
    <div className="pf-who">
      <h1>{profile.name}</h1>
      {profile.hostVerified && <p><Icon name="shield" /> Verified host</p>}
    </div>
    <div className="pf-photo-actions">
      <label className="mf-btn mf-btn--quiet mf-btn--small">{working ? "Saving" : profile.avatar ? "Change photo" : "Add a photo"}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="live-sr-only" disabled={working}
          onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {profile.avatar && <button type="button" className="live-link-button" aria-label="Remove photo" disabled={working} onClick={() => void remove()}>Remove</button>}
    </div>
    {error ? <p className="mf-error" role="alert">{error}</p>
      : !profile.avatar && <p className="mf-hint">So the host and the group know who to look for. Anyone on Mehfil can see it.</p>}
  </div>;
}
