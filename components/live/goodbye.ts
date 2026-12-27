const KEY = "mehfil-goodbye";

/** Leaves the app for the landing page after signing out, which shows `message` there once. */
export function leaveWith(message: string) {
  try { window.sessionStorage.setItem(KEY, message); } catch { /* Leave without a message. */ }
  window.location.assign("/");
}

export function takeGoodbye() {
  try {
    const message = window.sessionStorage.getItem(KEY) || "";
    window.sessionStorage.removeItem(KEY);
    return message;
  } catch { return ""; }
}
