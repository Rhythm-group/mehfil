import { notFound } from "next/navigation";

const policies = {
  guidelines: {
    title: "Community guidelines",
    sections: [
      ["Be respectful", "Harassment, threats, discrimination, unwanted sexual attention, and sharing another person's private information are prohibited."],
      ["Meet safely", "Use the public event details to decide whether a meetup suits you. Tell someone you trust where you are going. Hosts and guests should follow venue rules and local law."],
      ["Report problems", "Use the report control on a Mehfil gathering or the grievance form for safety, privacy, or content concerns. For immediate danger, contact local emergency services."],
    ],
  },
  "host-rules": {
    title: "Host rules",
    sections: [
      ["Before publishing", "Hosts must complete their profile and have their hosting application reviewed. Publish accurate times, locations, capacity, costs, and house rules. The current Mehfil flow supports free meetups only."],
      ["During the meetup", "Choose a suitable venue, respect its capacity and permissions, communicate changes promptly, and treat guests fairly. Do not promote illegal drugs, unsafe conduct, harassment, or pressure to drink alcohol."],
      ["Guest information", "Use guest details only to run the meetup. Do not publish private addresses, phone numbers, or private room messages elsewhere. Remove a guest only for a legitimate event or safety reason."],
    ],
  },
  terms: {
    title: "Terms of use",
    sections: [
      ["Using Mehfil", "Mehfil helps people discover and host small meetups. Meetups are created by hosts; hosts decide whether to approve requests when approval is enabled. You must provide accurate account information and follow our community guidelines."],
      ["Changes and safety", "A host may cancel a meetup, and we may remove content or restrict access when needed for safety or rule enforcement. Attending an in-person event involves personal judgment; report concerns through our grievance page."],
      ["Current pricing", "The current Mehfil flow supports free meetups. No payment is collected through this flow."],
    ],
  },
  privacy: {
    title: "Privacy notice",
    sections: [
      ["What we collect", "Account sign-in uses your phone number. Your profile may include your name, email, and date of birth. For meetups we store hosting applications, event details, requests, messages, attendance, reviews, and safety reports. The grievance form stores the contact details and description you submit."],
      ["How information is shared", "Hosts see guest names and introductions for their meetups. Approved guests and hosts can use the private event room. Exact venue details are shown to an approved guest on the meetup day."],
      ["Why we use it", "We use this information to operate account access, event reservations, hosting, safety review, and support. Our hosting and authentication providers process data needed to deliver the service."],
      ["Your choices", "You can edit your profile and submit a privacy or deletion request through the grievance form. Records may need to be retained while a safety issue or legal obligation is being handled."],
    ],
  },
  cookies: {
    title: "Cookies and local storage",
    sections: [
      ["Essential storage", "The sign-in provider uses browser storage to keep you signed in. Mehfil stores your light or dark theme choice in local storage on your device."],
      ["Your control", "You can sign out and clear site data in your browser. Clearing site data removes your local theme choice and saved links and may sign you out."],
    ],
  },
} as const;

type PolicySlug = keyof typeof policies;

export function generateStaticParams() { return Object.keys(policies).map((slug) => ({ slug })); }

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const { slug } = await params;
  if (!(slug in policies)) notFound();
  const policy = policies[slug as PolicySlug];
  return <div className="live-shell"><main className="live-app live-legal"><a href="/events">← Back to events</a><p className="eyebrow">MEHFIL · UPDATED 1 DECEMBER 2026</p><h1>{policy.title}</h1>{policy.sections.map(([heading, copy]) => <section key={heading}><h2>{heading}</h2><p>{copy}</p></section>)}<p>Questions or concerns? <a href="/grievance">Contact us through the grievance form.</a></p></main></div>;
}
