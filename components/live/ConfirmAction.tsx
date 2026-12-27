"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLive } from "./LiveContext";

type Props = {
  /** The button that starts it. `aria` says it in full where several look the same. */
  label: string;
  aria?: string;
  /** For steps that are fine to take, only worth a second look: no red. */
  calm?: boolean;
  question: string;
  /** What happens if they go ahead. */
  children: React.ReactNode;
  yes: string;
  no: string;
  /** Resolves to whether it worked. */
  onConfirm: () => Promise<boolean>;
};

/** Something that can't simply be undone: says what will happen, in place, before doing it. */
export default function ConfirmAction({ label, aria, calm, question, children, yes, no, onConfirm }: Props) {
  const { busy } = useLive();
  const [asking, setAsking] = useState(false);
  const id = useId();
  const open = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (asking) confirm.current?.focus(); else if (wasAsking.current) open.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  return <div className="mf ca" data-asking={asking || undefined} data-calm={calm || undefined}>
    {!asking ? <button ref={open} type="button" className="mf-btn mf-btn--quiet mf-btn--small ca-open" aria-label={aria} disabled={busy} onClick={() => setAsking(true)}>{label}</button>
      : <div className="ca-box" role="group" aria-labelledby={id} onKeyDown={(e) => { if (e.key === "Escape") setAsking(false); }}>
        <p><strong id={id}>{question}</strong> {children}</p>
        <div className="ca-buttons">
          <button ref={confirm} type="button" className={`mf-btn mf-btn--${calm ? "strong" : "danger"} mf-btn--small`} disabled={busy} aria-busy={busy || undefined}
            onClick={() => void onConfirm().then((done) => { if (done) setAsking(false); })}>{yes}</button>
          <button type="button" className="mf-btn mf-btn--quiet mf-btn--small" disabled={busy} onClick={() => setAsking(false)}>{no}</button>
        </div>
      </div>}
  </div>;
}
