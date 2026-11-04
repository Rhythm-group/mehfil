export interface DemoTimelineControlProps {
  clock: string;
  onChangeClock: (value: string) => void;
}

export default function DemoTimelineControl({
  clock,
  onChangeClock,
}: DemoTimelineControlProps) {
  return (
    <details className="demo-controls">
      <summary>
        Gathering timeline ·{" "}
        {clock === "before"
          ? "Before the gathering"
          : clock === "during"
            ? "Gathering day"
            : "After the gathering"}
      </summary>
      <div className="simulation">
        <label htmlFor="clock">Gathering timeline</label>
        <select
          id="clock"
          value={clock}
          onChange={(e) => onChangeClock(e.target.value)}
        >
          <option value="before">Before gathering day</option>
          <option value="during">Gathering day · Address window open</option>
          <option value="after">Gathering ended · Feedback open</option>
        </select>
        <small>Preview arrival details for each part of the gathering.</small>
      </div>
    </details>
  );
}
