/** "mehfil", with a dotless i so the orange dot can be drawn on its own. Sized by font-size. */
export default function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`mf-mark ${className}`} role="img" aria-label="Mehfil"><span aria-hidden="true">mehf<i>ı</i>l</span></span>;
}
