const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Props = { id: string; value?: string; error?: string };

/** Day, month and year as three fields: typing a birth year beats scrolling a calendar back decades. Read with `readDateOfBirth`. */
export default function DateOfBirth({ id, value = "", error }: Props) {
  const [year = "", month = "", day = ""] = value.split("-");
  const field = { className: "mf-input", "aria-invalid": Boolean(error) || undefined, "aria-describedby": `${id}-hint${error ? ` ${id}-error` : ""}` };
  return <fieldset className="mf-group">
    <legend className="mf-field">Date of birth</legend>
    <div className="mf-dob">
      <label>Day<input {...field} id={id} name="day" inputMode="numeric" autoComplete="bday-day" maxLength={2} defaultValue={day && String(Number(day))} /></label>
      <label>Month<select {...field} name="month" autoComplete="bday-month" defaultValue={month && String(Number(month))}>
        <option value="">Choose</option>
        {MONTHS.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
      </select></label>
      <label>Year<input {...field} name="year" inputMode="numeric" autoComplete="bday-year" maxLength={4} defaultValue={year} /></label>
    </div>
    <p className="mf-hint" id={`${id}-hint`}>Only checked when a gathering has an age limit. Hosts and guests never see it.</p>
    {error && <p className="mf-error" id={`${id}-error`}>{error}</p>}
  </fieldset>;
}
