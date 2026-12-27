"use client";

import { useEffect, useRef, useState } from "react";
import type { Event } from "@/types/domain";
import { Icon } from "./Art";
import type { CardFormat, CardKind } from "@/lib/share-image";

/** Saves a file through the browser's download (on iPhone this opens it, ready to save). */
export function downloadFile(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

/**
 * "Share that you're going" (or hosting): a story or post image for Instagram, WhatsApp Status
 * and the rest. Phones open their share sheet with the image; computers download it.
 */
export default function ShareCard({ event, kind, firstName }: { event: Event; kind: CardKind; firstName?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<CardFormat>("story");
  const [showName, setShowName] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState("");
  const [canShareFiles, setCanShareFiles] = useState(false);
  const inviteUrl = typeof window === "undefined" ? "" : `${window.location.origin}/r/${encodeURIComponent(event.id)}?join=1`;

  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    let active = true;
    setFile(null);
    setStatus("");
    import("@/lib/share-image")
      .then(({ renderShareCard }) => renderShareCard(event, { format, kind, firstName: showName ? firstName : undefined, inviteUrl }))
      .then((made) => {
        if (!active) return;
        setFile(made);
        setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(made); });
        setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [made] }));
      })
      .catch(() => { if (active) setStatus("The image couldn't be made. You can still copy the invite link."); });
    return () => { active = false; };
  }, [open, format, showName, event, kind, firstName, inviteUrl]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const close = () => { dialog.current?.close(); };

  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: `${kind === "hosting" ? "I'm hosting" : "I'm going to"} ${event.title} on Mehfil. Join me: ${inviteUrl}` });
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") { downloadFile(file); setStatus("Your browser couldn't share it, so the image was downloaded instead."); }
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); setStatus("Invite link copied."); }
    catch { setStatus(`Copy this link: ${inviteUrl}`); }
  };

  const title = kind === "hosting" ? "Share your gathering" : "Share that you're going";
  return <>
    <button ref={opener} type="button" className="mf-btn mf-btn--quiet" onClick={() => setOpen(true)}>{kind === "hosting" ? "Share to story or status" : "Share that you're going"}</button>
    {open && <dialog ref={dialog} className="mf ev-sheet sc" aria-labelledby="share-card-title" onClose={() => { setOpen(false); opener.current?.focus(); }}>
      <div className="ev-sheet-head">
        <h2 id="share-card-title">{title}</h2>
        <button type="button" className="ev-round" aria-label="Close" onClick={close}><Icon name="close" /></button>
      </div>
      <div className="sc-body">
        <div className="sc-preview" data-format={format} aria-busy={!file || undefined}>
          {file && preview ? <img src={preview} alt={`Preview: ${kind === "hosting" ? "I'm hosting" : "I'm going to"} ${event.title}`} /> : <p role="status">Making your card</p>}
        </div>
        <div className="sc-options">
          <fieldset className="mf-group">
            <legend className="mf-field">Size</legend>
            <div className="mf-picks">
            <label><input type="radio" name="share-format" checked={format === "story"} onChange={() => setFormat("story")} /><span>Story or status</span></label>
            <label><input type="radio" name="share-format" checked={format === "post"} onChange={() => setFormat("post")} /><span>Post</span></label></div>
          </fieldset>
          {kind === "going" && firstName && <label className="sc-name"><input type="checkbox" className="mf-switch" checked={showName} onChange={(e) => setShowName(e.target.checked)} /><span>Show my first name</span></label>}
          <p className="mf-hint">The card shows the gathering, the date and the neighbourhood, and a code friends can scan to join. It never shows your entry pass or the exact address.</p>
          <div className="ev-buttons">
            {canShareFiles
              ? <button type="button" className="mf-btn" disabled={!file} onClick={() => void share()}>Share</button>
              : <button type="button" className="mf-btn" disabled={!file} onClick={() => file && downloadFile(file)}>Download image</button>}
            <button type="button" className="mf-btn mf-btn--quiet" onClick={() => void copy()}>Copy invite link</button>
          </div>
          <p className="mf-hint">{canShareFiles ? "Choose Instagram for a story or post, or WhatsApp for your status." : "Post the image from your phone's gallery to your Instagram story or WhatsApp status."}</p>
          <p className="mf-hint" role="status">{status}</p>
        </div>
      </div>
    </dialog>}
  </>;
}
