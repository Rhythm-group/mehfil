import { LOGO } from "@/lib/logo";

/** The Mehfil logo. Letters take the text colour and the chair is orange. Sized by font-size. */
export default function Wordmark({ className = "" }: { className?: string }) {
  return <svg className={`mf-mark ${className}`} viewBox={`0 ${-LOGO.height} ${LOGO.width} ${LOGO.height + 1}`} role="img" aria-label="Mehfil">
    <path fill="currentColor" d={LOGO.letters} /><path className="mf-chair" d={LOGO.chair} />
  </svg>;
}
