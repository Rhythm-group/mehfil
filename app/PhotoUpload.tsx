"use client";
import { useEffect, useRef, useState } from "react";
export default function PhotoUpload({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [source, setSource] = useState("");
  const [crop, setCrop] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function render(src: string, offset: number, version: number) {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.width * image.height > 40_000_000)
      throw Error("Choose a smaller photo (under 40 megapixels).");
    const ratio = 4 / 3;
    let width = image.width,
      height = image.height;
    if (width / height > ratio) width = height * ratio;
    else height = width / ratio;
    const x = ((image.width - width) * offset) / 100,
      y = ((image.height - height) * offset) / 100;
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Photo editing is unavailable in this browser.");
    ctx.drawImage(image, x, y, width, height, 0, 0, 960, 720);
    let result = canvas.toDataURL("image/jpeg", 0.75);
    if (result.length > 280000) result = canvas.toDataURL("image/jpeg", 0.5);
    if (result.length > 360000)
      throw Error("This photo is too detailed. Try a smaller image.");
    if (version === generation.current) onChange(result);
  }
  async function choose(file?: File) {
    if (!file) return;
    const version = ++generation.current;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Choose a photo under 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error("Could not read that photo."));
        reader.readAsDataURL(file);
      });
      if (version !== generation.current) return;
      setSource(data);
      setCrop(50);
      await render(data, 50, version);
    } catch (err) {
      if (version === generation.current) setError((err as Error).message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  }
  return (
    <section className="photo-upload" aria-label="Gathering photo">
      <h2>
        Photo <span>(optional)</span>
      </h2>
      <div className="upload-preview">
        {value ? (
          <img src={value} alt="Gathering photo preview" />
        ) : (
          <p>Add a photo of your space or activity</p>
        )}
      </div>
      <label className="photo-picker">
        {value ? "Change photo" : "Choose photo"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </label>
      <small>JPG, PNG or WebP · Up to 10 MB · Cropped to 4:3</small>
      <small>
        Use a photo you may share. Avoid private addresses and people without
        consent.
      </small>
      {busy && <p role="status">Preparing photo…</p>}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {value && source && (
        <label>
          Adjust crop
          <input
            type="range"
            min="0"
            max="100"
            value={crop}
            onChange={(e) => {
              const next = Number(e.target.value);
              setCrop(next);
              const version = ++generation.current;
              render(source, next, version).catch((err) =>
                setError((err as Error).message),
              );
            }}
          />
        </label>
      )}
      {value && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            generation.current++;
            setSource("");
            onChange("");
            setError("");
            setBusy(false);
          }}
        >
          Remove photo
        </button>
      )}
    </section>
  );
}
