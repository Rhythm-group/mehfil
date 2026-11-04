import React from "react";
import type { Event, State, DemoAuth } from "@/types";
import { reviewTags } from "@/lib/domain";

export interface ReviewsPanelProps {
  event: Event;
  user: string;
  clock: string;
  state: State;
  auth: DemoAuth;
  onSubmitReview: (to: string, rating: number, tags: string[]) => void;
}

export default function ReviewsPanel({
  event,
  user,
  clock,
  state,
  auth,
  onSubmitReview,
}: ReviewsPanelProps) {
  if (clock !== "after") {
    return (
      <div className="empty">
        <h2>Feedback opens after the gathering.</h2>
        <p>
          Feedback opens after the gathering, for checked-in guests and their host.
        </p>
      </div>
    );
  }

  const eligibleRequests = state.requests.filter(
    (r) =>
      r.eventId === event.id &&
      r.checkedIn &&
      r.status === "approved" &&
      (event.host === user || r.user === user),
  );

  return (
    <section className="reviews-panel">
      <h2>Leave feedback</h2>
      <p>
        Only checked-in pairs can review. Reviews remain hidden until both submit.
      </p>
      {eligibleRequests.map((r) => {
        const to = event.host === user ? r.user : event.host;
        const recipientName =
          auth.profiles.find((p) => p.id === to)?.name || to;
        const own = state.reviews.find(
          (a) => a.eventId === event.id && a.from === user && a.to === to,
        );
        const other = state.reviews.find(
          (a) => a.eventId === event.id && a.from === to && a.to === user,
        );

        return (
          <div className="review-pair" key={r.id}>
            <h3>{recipientName}</h3>
            {own ? (
              <p>
                {other
                  ? `Both reviews are in. You gave ${own.rating}/5. ${recipientName} gave ${other.rating}/5. ${other.tags.join(", ")}`
                  : "Your review is saved and hidden until they submit."}
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  onSubmitReview(
                    to,
                    Number(f.get("rating")),
                    f.getAll("tags").map(String),
                  );
                }}
              >
                <label>
                  Rating
                  <select name="rating" required defaultValue="">
                    <option value="" disabled>
                      Choose your rating
                    </option>
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? "star" : "stars"}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend>What stood out? (optional)</legend>
                  {reviewTags.map((t) => (
                    <label className="check" key={t}>
                      <input name="tags" type="checkbox" value={t} />
                      {t}
                    </label>
                  ))}
                </fieldset>
                <button className="primary">Submit feedback</button>
              </form>
            )}
          </div>
        );
      })}
      {!eligibleRequests.length && (
        <p>
          No eligible attendance yet. Ask the host to check in your pass first.
        </p>
      )}
    </section>
  );
}
