import type { DemoProfile } from "@/types/auth";
import type { Request } from "@/types/domain";

export function profileIsComplete(profile: DemoProfile | null): boolean {
  return Boolean(profile && profile.name.trim() && profile.name !== "New member" &&
    profile.email.trim() && profile.dob);
}

export function requestStatusText(request: Pick<Request, "status" | "checkedIn">): string {
  if (request.checkedIn) return "Checked in";
  switch (request.status) {
    case "approved": return "Confirmed";
    case "pending": return "Waiting for host approval";
    case "waitlisted": return "On the waitlist";
    case "declined": return "Declined by the host";
    case "removed": return "Place removed by the host";
    case "cancelled": return "Cancelled";
    default: return "Attendance recorded";
  }
}

export function eventHasStarted(date: string, time: string, today: string, nowTime: string): boolean {
  return date < today || (date === today && time <= nowTime);
}
