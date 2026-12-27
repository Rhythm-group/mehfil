"use client";

import { useRef, useState } from "react";

export type CityOption = { name: string; state: string; value: string };
type Props = { value: string; error?: string; onChange: (city: string) => void; find: (q: string) => Promise<CityOption[]> };

/** City, with matching places listed under the field as someone types. Works with arrow keys and Enter too. */
export default function CityField({ value, error, onChange, find }: Props) {
  const [options, setOptions] = useState<CityOption[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const asked = useRef(0);
  const showing = open && options.length > 0;

  const type = (text: string) => {
    onChange(text);
    setActive(-1);
    const version = ++asked.current;
    if (text.trim().length < 2) { setOptions([]); return; }
    // Suggestions are a help; the city is checked again on Continue.
    find(text).then((found) => { if (version === asked.current) { setOptions(found); setOpen(true); } }).catch(() => undefined);
  };
  const choose = (option: CityOption) => { asked.current++; onChange(option.value); setOpen(false); setActive(-1); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!showing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((at) => (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + options.length) % options.length);
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(options[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); setActive(-1); }
  };

  return <div className="mf-group cr-city">
    <label className="mf-field" htmlFor="listing-city">City</label>
    <input id="listing-city" className="mf-input" value={value} maxLength={80} autoComplete="off" role="combobox" aria-expanded={showing} aria-controls="listing-city-options" aria-autocomplete="list"
      aria-activedescendant={showing && active >= 0 ? `listing-city-${active}` : undefined} aria-invalid={error ? true : undefined} aria-describedby={error ? "listing-city-error" : undefined}
      onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown} onFocus={() => setOpen(true)} onBlur={() => { asked.current++; setOpen(false); }} />
    <ul id="listing-city-options" role="listbox" aria-label="Matching places" hidden={!showing}>
      {options.map((option, i) => <li key={`${option.value}-${option.state}`} id={`listing-city-${i}`} role="option" aria-selected={i === active}
        onMouseDown={(e) => e.preventDefault()} onClick={() => choose(option)}>{option.name}<span>{option.state}</span></li>)}
    </ul>
    {error && <p className="mf-error" id="listing-city-error">{error}</p>}
  </div>;
}
