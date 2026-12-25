/**
 * Desktop browsers open a date or time picker only from the small icon inside the field;
 * a click anywhere else just selects the hour or day for typing. Open the picker on any
 * click instead. Typing still works, and phones already open their picker on tap.
 */
export function openPicker(event: React.MouseEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  if (input.disabled || input.readOnly) return;
  try { input.showPicker?.(); } catch { /* Not allowed here (e.g. inside a cross-origin frame): keep the default. */ }
}
