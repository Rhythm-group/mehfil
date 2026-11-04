import type { Event, Request, DemoProfile } from "@/types";
import Art from "@/components/layout/Art";
import { dateLabel, timeLabel } from "@/components/layout/formatters";

export interface EntryPassProps {
  event: Event;
  request?: Request;
  profile?: DemoProfile;
  qr: string;
  onGo: (view: string) => void;
}

export default function EntryPass({
  event,
  request,
  profile,
  qr,
  onGo,
}: EntryPassProps) {
  if (request?.status !== "approved") {
    return (
      <div className="empty">
        <h2>Hosts do not need an entry pass.</h2>
        <p>
          Use Profile to sign in as an approved guest, or open Door check-in to welcome guests.
        </p>
      </div>
    );
  }

  return (
    <section
      className={`pass-panel ticket-surface ${request.checkedIn ? "ticket-used" : ""}`}
    >
      <div className="ticket-event">
        <div className="ticket-photo">
          <Art kind={event.symbol} event={event} />
        </div>
        <div>
          <span>MEHFIL ENTRY</span>
          <strong>{event.title}</strong>
          <small>
            {event.area}
            {event.city ? `, ${event.city}` : ""}
          </small>
        </div>
      </div>
      <p className="eyebrow">
        ENTRY PASS · {request.checkedIn ? "USED" : "APPROVED"}
      </p>
      <h2>Your entry pass</h2>
      <p className="pass-name">
        {profile?.name} ·{" "}
        {request.checkedIn ? "Already checked in" : "Approved guest"}
      </p>
      {request.checkedIn ? (
        <div className="used-pass">
          ✓ Checked in
          <p>
            This pass has been used. It cannot admit another person.
          </p>
        </div>
      ) : (
        qr && (
          <img
            src={qr}
            width={240}
            height={240}
            alt="Entry QR code"
          />
        )
      )}
      <p>
        {event.title}
        <br />
        {dateLabel(event.date)} · {timeLabel(event.time)} IST
      </p>
      {!request.checkedIn && (
        <details>
          <summary>Show entry code for manual check-in</summary>
          <code>{request.token}</code>
        </details>
      )}
      <button className="text-button" onClick={() => onGo("room")}>
        Open group conversation
      </button>
      <p className="ticket-help">
        {request.checkedIn
          ? "Checked in."
          : "Show this QR to your host."}
      </p>
    </section>
  );
}
