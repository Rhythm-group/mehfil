"use client";

import { useEffect, useState } from "react";
import type { Review } from "@/types/domain";
import { useLive } from "@/components/live/LiveContext";
import { livePost, liveRequest } from "@/lib/api/live";

export default function ReviewsView() {
  const { event, hasRoom, mine, isHost, userId, profile, state, busy, run, go, showError, today } = useLive();
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    if (!event?.id || !profile) return;
    liveRequest<Review[]>(`/events/${encodeURIComponent(event.id)}/reviews`).then(setReviews).catch(showError);
  }, [event?.id, profile?.id]);

  if (!event || !hasRoom) {
    return <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button><p>Only confirmed guests and the host can view feedback.</p></section>;
  }

  const reviewedByMe = (to: string) => reviews.some((review) => review.from === userId && review.to === to);
  const guestsToReview = state.requests.filter((r) => r.eventId === event.id && r.checkedIn && !reviewedByMe(r.user));

  return <section className="live-panel"><button className="back" onClick={() => go("room")}>← Room</button>
    <h1>Feedback · {event.title}</h1>
    <p>Feedback opens after the gathering day. Each person's rating stays private until both people submit.</p>
    {reviews.map((review, index) => <p className="live-row" key={`${review.from}-${review.to}-${index}`}>{review.from === userId ? "Your feedback" : "Feedback about you"}: {review.rating}/5 {review.tags.join(", ")}</p>)}
    {event.date >= today ? <p className="live-next-step">You can leave feedback after the gathering day.</p>
      : !isHost && !mine?.checkedIn ? <p className="live-next-step">Only checked-in guests can leave feedback.</p>
      : isHost && !guestsToReview.length ? <p>You have reviewed every checked-in guest.</p>
      : !isHost && reviewedByMe(event.host) ? <p>Your feedback has been submitted.</p>
      : <form onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(async () => {
          await livePost(`/events/${event.id}/reviews`, { to: data.get("to"), rating: Number(data.get("rating")), tags: [] });
          setReviews(await liveRequest<Review[]>(`/events/${event.id}/reviews`));
        }, "Feedback saved.");
      }}>
        <label>Review {isHost ? "a checked-in guest" : "your host"}
          <select name="to" required>{isHost
            ? guestsToReview.map((r) => <option key={r.id} value={r.user}>{r.guestName || "Guest"}</option>)
            : <option value={event.host}>Host</option>}</select>
        </label>
        <label>Rating <select name="rating" required>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
        <button className="primary" disabled={busy}>Submit feedback</button>
      </form>}
  </section>;
}
