import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

/**
 * Every endpoint and the file that calls it. A new endpoint fails this test until it has a screen here
 * or is listed as needing none, so nothing gets built and then forgotten in the interface.
 */
const SCREENS: Record<string, string> = {
  // Finding a gathering and joining it
  "GET events": "live/useFeed.ts",
  "GET events/cities": "live/useFeed.ts",
  "GET events/[id]": "live/LiveApp.tsx",
  "GET events/[id]/quota": "live/views/EventView.tsx",
  "POST events/[id]/rsvp": "live/JoinSheet.tsx",
  "POST events/[id]/cancel": "live/CantMakeIt.tsx",
  "POST events/[id]/reports": "live/views/EventView.tsx",
  "GET state": "live/LiveApp.tsx",
  // Signing in and the profile
  "GET users/me": "live/LiveApp.tsx",
  "PATCH users/me": "live/ProfileSetup.tsx",
  "POST users/me/email-verification": "live/NotificationSettings.tsx",
  "GET users/me/export": "live/AccountData.tsx",
  "POST users/me/delete": "live/AccountData.tsx",
  "POST uploads/avatar": "live/ProfilePhoto.tsx",
  "DELETE uploads/avatar": "live/ProfilePhoto.tsx",
  "POST push/subscription": "../lib/push-client.ts",
  "DELETE push/subscription": "../lib/push-client.ts",
  // My gatherings
  "POST events/[id]/checkout": "live/Payments.tsx",
  "GET friend-invites/[token]": "live/PlusOne.tsx",
  "POST friend-invites/[token]/claim": "live/PlusOne.tsx",
  "POST events/[id]/friend/remove": "live/PlusOne.tsx",
  "POST notifications/read": "live/NotificationBell.tsx",
  // The group's room
  "GET events/[id]/room": "live/views/RoomView.tsx",
  "GET events/[id]/messages": "live/views/RoomView.tsx",
  "POST events/[id]/messages": "live/views/RoomView.tsx",
  "PATCH events/[id]/messages/[messageId]": "live/views/RoomView.tsx",
  // People
  "GET events/[id]/reviews": "live/views/ReviewsView.tsx",
  "POST events/[id]/reviews": "live/views/ReviewsView.tsx",
  "GET people/[id]": "live/views/PersonView.tsx",
  "POST people/[id]/follow": "live/views/PersonView.tsx",
  "DELETE people/[id]/follow": "live/views/PersonView.tsx",
  "POST people/[id]/block": "live/views/PersonView.tsx",
  "DELETE people/[id]/block": "live/views/ProfileView.tsx",
  "POST people/[id]/report": "live/views/PersonView.tsx",
  // Hosting
  "GET host/verification": "live/views/HostView.tsx",
  "POST host/verification": "live/HostStart.tsx",
  "GET host/payments": "live/Payments.tsx",
  "POST host/payments/connect": "live/Payments.tsx",
  "POST host/payments/disconnect": "live/Payments.tsx",
  "GET cities": "live/views/CreateView.tsx",
  "GET host/drafts": "live/views/HostView.tsx",
  "POST host/drafts": "live/views/CreateView.tsx",
  "DELETE host/drafts/[id]": "live/views/HostView.tsx",
  "POST uploads/cover": "live/views/CreateView.tsx",
  "POST events": "live/views/CreateView.tsx",
  "PATCH events/[id]": "live/views/CreateView.tsx",
  "POST requests/[id]/status": "live/HostGathering.tsx",
  "POST requests/[id]/payment": "live/Payments.tsx",
  "POST events/[id]/cancel-event": "live/HostGathering.tsx",
  "POST organizer/check-in": "live/views/CheckinView.tsx",
  // Everything else
  "POST grievances": "live/GrievanceForm.tsx",
  "POST email/unsubscribe": "../app/email/unsubscribe/page.tsx",
};

const NO_SCREEN: Record<string, string> = {
  "GET email/verify": "link in the confirmation email; ends on /signin?email=…",
  "GET pay/[token]": "payment link in an email; ends on Razorpay",
  "GET host/verification/callback": "return from DigiLocker; ends on Host studio",
  "GET host/payments/callback": "return from Razorpay; ends on Host studio",
  "GET health": "uptime check",
  "POST maintenance": "scheduled clean-up",
  "POST notifications/send": "scheduled",
  "POST payments/sync": "scheduled",
  "POST payments/webhook": "from Razorpay",
  "POST email/webhook": "from the email provider",
};

const root = "app/api/v1/";
const endpoints = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("route.ts")).flatMap((file) =>
  [...readFileSync(root + file, "utf8").matchAll(/export (?:async function|function|const) (GET|POST|PATCH|PUT|DELETE)\b/g)]
    .map(([, method]) => `${method} ${file.replace(/\/route\.ts$/, "")}`));

test("every endpoint has a screen, or a reason not to", () => {
  assert.deepEqual([...endpoints].sort(), [...Object.keys(SCREENS), ...Object.keys(NO_SCREEN)].sort());
});

test("each screen still calls its endpoint", () => {
  for (const [endpoint, file] of Object.entries(SCREENS)) {
    const [method, path] = endpoint.split(" ");
    const source = readFileSync(`components/${file}`, "utf8").replaceAll("${path}/", "/people/${id}/");
    // "/events/[id]/rsvp" as written in code: `/events/${event.id}/rsvp`, up to the end of the string or a query.
    const pattern = path.split(/\[\w+\]/).map((part) => part.replace(/[/-]/g, "\\$&")).join("\\$\\{[^}]+\\}");
    if (file.startsWith("../app/")) { // A plain form, which works without JavaScript.
      assert.match(source, new RegExp(`method="${method.toLowerCase()}" action=\\{\`/api/v1/${pattern}/`), `${file} should post to ${endpoint}`);
      continue;
    }
    const calls = [...source.matchAll(new RegExp(`(\\w+)(?:<[^\`"()]*>)?\\((?:apiUrl\\()?[\`"](?:/api/v1)?/${pattern}/?(?:[\`"]|\\?|\\$\\{query)(?=([^(]{0,80}))`, "g"))];
    const methods = calls.map(([, helper, after]) => helper === "livePost" ? "POST" : /method: "(\w+)"/.exec(after)?.[1] || "GET");
    assert.ok(methods.includes(method), `${file} should call ${endpoint}; found ${methods.join(", ") || "no calls"}`);
  }
});
