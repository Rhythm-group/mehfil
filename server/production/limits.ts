import { adminDb, ApiFailure, dbResult } from "./config";

/**
 * Limits on actions that could be repeated to harm others or run up costs. Undoing (unfollow,
 * unblock) is never limited. Checked and recorded in one database call (mehfil_take_action).
 */
const LIMITS = {
  report: { max: 10, seconds: 86_400, message: "You've sent several reports today. Our team reviews each one; for anything urgent, use Report a concern at the bottom of the page." },
  follow: { max: 60, seconds: 3_600, message: "You've followed a lot of hosts in the last hour. Try again a little later." },
  block: { max: 30, seconds: 3_600, message: "You've blocked a lot of people in the last hour. Try again a little later, or report a concern if someone is bothering you." },
  avatar: { max: 10, seconds: 3_600, message: "You've changed your photo several times in the last hour. Try again a little later." },
  cover: { max: 30, seconds: 86_400, message: "You've uploaded a lot of cover photos today. Try again tomorrow, or reuse one you've already added." },
  export: { max: 5, seconds: 3_600, message: "You've downloaded your data several times in the last hour. Try again a little later." },
} as const;

export type LimitedAction = keyof typeof LIMITS;

export async function takeAction(userId: string, action: LimitedAction) {
  const { max, seconds, message } = LIMITS[action];
  const allowed = dbResult(await adminDb().rpc("mehfil_take_action", { p_user_id: userId, p_action: action, p_max: max, p_window_seconds: seconds }));
  if (!allowed) throw new ApiFailure(message, 429);
}
