import { notFound } from "next/navigation";
import SiteChrome from "@/components/live/SiteChrome";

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
      ["Before publishing", "Hosts must complete their profile and verify their identity with Aadhaar through DigiLocker before publishing. Publish accurate times, locations, capacity, price and house rules. If you charge a price, guests pay you directly by UPI once their place is confirmed: add a UPI ID that is yours, confirm each payment when it arrives, and send refunds back promptly when they are due (see Prices and payments in the Terms)."],
      ["During the meetup", "Choose a suitable venue, respect its capacity and permissions, communicate changes promptly, and treat guests fairly. Do not promote illegal drugs, unsafe conduct, harassment, or pressure to drink alcohol."],
      ["Guest information", "Use guest details only to run the meetup. Do not publish private addresses, phone numbers, or private room messages elsewhere. Remove a guest only for a legitimate event or safety reason."],
    ],
  },
  terms: {
    title: "Terms of use",
    sections: [
      ["Using Mehfil", "Mehfil helps people discover and host small meetups. Meetups are created by hosts; hosts decide whether to approve requests when approval is enabled. You must provide accurate account information and follow our community guidelines."],
      ["Changes and safety", "A host may cancel a meetup, and we may remove content or restrict access when needed for safety or rule enforcement. Attending an in-person event involves personal judgment; report concerns through our grievance page."],
      ["Prices and payments", "Gatherings are free unless the host shows a price. For a priced gathering, once your place is confirmed you pay the host directly by UPI, to the UPI ID the host gave. Mehfil does not collect, hold or process the money, and cannot see or reverse a UPI payment; it only records the UPI reference you enter and the host's confirmation. Pay within 24 hours of your place being confirmed (sooner if the gathering is close, as shown on the gathering page), or the place is released for the next person. If you paid right at the deadline, you can still enter the UPI reference for 30 minutes after it: if the place is still free you get it back, and if it has gone the host must refund you in full. If you paid and then give up your place more than 24 hours before the gathering starts, the host removes you, or the host cancels the gathering, the host must refund you in full by UPI. If you give up your place less than 24 hours before it starts, there is no refund. Hosts must refund promptly and mark the refund as sent. If a payment or refund goes wrong, report it from the gathering page or through the grievance form; we can review what was recorded and restrict accounts, but disputes over the money itself are between the guest and the host."],
    ],
  },
  privacy: {
    title: "Privacy notice",
    sections: [
      ["What we collect", "Account sign-in uses your phone number. Your profile may include your name, email, and date of birth. For meetups we store event details (including a venue map pin if the host adds one), requests, messages, attendance, reviews, notifications and safety reports. For priced gatherings we store the host's UPI ID, what each guest owes, the payment deadline, the 12-digit UPI reference the guest enters, and when the host confirmed the payment or a refund. We never see your bank details or the payment itself. The grievance form stores the contact details and description you submit. If you become a host, we verify your identity with Aadhaar through DigiLocker, with your consent. We keep only your name as it appears on Aadhaar, the last four digits of your Aadhaar number and a one-way code that stops the same Aadhaar being used for two host accounts. We never store your full Aadhaar number or the document. Cover photos you upload are public."],
      ["How information is shared", "Hosts see guest names and introductions for their meetups. For priced gatherings, a host's UPI ID is shown only to guests with a confirmed place, so they can pay; the host and that guest (and no one else) see the payment's status, amount and the UPI reference the guest entered. Approved guests and hosts can use the private event room. Room messages are deleted 3 days after the gathering, unless they are needed for a safety report that is still being reviewed; they may remain in encrypted database backups until those backups expire. Exact venue details are shown to an approved guest on the meetup day. Hosts also see your answers to their questions. Listings show a host's first name and last initial, whether they verified their identity, how many gatherings they have hosted, and an average rating once at least three guests have rated them. Individual ratings are never shown. Your Aadhaar details are never shown to guests or other hosts."],
      ["Your profile", "Your profile shows your first name and last initial, your photo, \"about me\" line and interests if you add them, how many gatherings you have attended, and, for hosts, the track record above and how many people follow you. Anyone on Mehfil can see your profile and photo. Hosts see who asks to join; they see how many people follow them, not who. If you block someone, they can't ask to join your gatherings and you won't see their messages; they aren't told. Reports about a person are private and reviewed by our team. If you add Instagram, Snapchat, LinkedIn or X usernames, they are shown publicly on your profile as links to those sites; remove them any time from your profile. We store only the usernames, and the other site's own privacy terms apply once someone follows a link."],
      ["Bringing a friend", "If you bring a friend (+1), they accept with their own account. You see your friend's first name once they accept, your friend sees yours, and the host sees you both as a party."],
      ["Emails", "If you confirm your email address, we email you about your requests and gatherings: decisions, waitlist changes, cancellations, reminders and feedback requests, and, for hosts, new requests and summaries. You choose which of these you get in your profile, and every email has a link to stop that kind. We never put a venue's exact address in an email. Emails are sent through our email provider (Google's Gmail, or Resend), which processes your address and the message to deliver it."],
      ["Phone notifications and offline use", "If you turn on notifications for a phone, your browser's push service (from Google, Apple, Mozilla or Microsoft) delivers them; we store only the delivery address your browser gives us, and signing out turns them off for that phone. So that your entry pass and the day's details open without signal, the app keeps a copy of your upcoming confirmed gatherings on your device. It is removed after the gathering and when you sign out."],
      ["Why we use it", "We use this information to operate account access, event reservations, hosting, safety review, and support. Our hosting, authentication and email providers process data needed to deliver the service. Our error-monitoring provider (Sentry, in the United States) receives technical error reports and request timings, without your name, contact details, messages or sign-in data. Maps on a gathering page are loaded from Google Maps, which receives the venue's map position when a host or confirmed guest views it."],
      ["Your choices", "You can edit your profile, choose which notifications you get, download a copy of your data, and delete your account from your profile at any time. Deleting your account cancels gatherings you are hosting (guests are told), gives up your places, and deletes your profile, photo, requests, messages, reviews and notifications. Safety reports you made, or that mention you, are kept without your account so they can still be reviewed. If you verified as a host, we keep only the one-way code from that check, never your Aadhaar number, for 180 days so the same Aadhaar can't verify a new host account straight away. You can also send a privacy request through the grievance form."],
    ],
  },
  cookies: {
    title: "Cookies and local storage",
    sections: [
      ["Essential storage", "Mehfil does not use advertising or tracking cookies. To work, it keeps a few things on your device: your sign-in (stored by our sign-in provider), and while you verify your identity as a host, a short-lived secure cookie that links the DigiLocker step to your browser."],
      ["Making the app work offline", "So that your entry pass and the day's details open without signal, the app keeps a copy of your upcoming confirmed gatherings and passes on your device, and the app's own files (not your data) in your browser's cache. Hosts' door check-ins made without signal wait on the device until they can be sent. The copy is removed after the gathering and when you sign out."],
      ["Your preferences", "Your light or dark theme and the city you chose on Discover are remembered on your device. If you open a friend's +1 link, its code is kept for that browser tab until you accept."],
      ["Your control", "You can sign out, and clear site data in your browser settings. Clearing site data removes everything above, including the offline copy, and signs you out."],
    ],
  },
} as const;

type PolicySlug = keyof typeof policies;

export function generateStaticParams() { return Object.keys(policies).map((slug) => ({ slug })); }

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const { slug } = await params;
  if (!(slug in policies)) notFound();
  const policy = policies[slug as PolicySlug];
  return <SiteChrome><div className="live-legal"><p className="eyebrow">Updated 26 December 2026</p><h1>{policy.title}</h1>{policy.sections.map(([heading, copy]) => <section key={heading}><h2>{heading}</h2><p>{copy}</p></section>)}<p>Questions or concerns? <a href="/grievance/">Contact us through the report form.</a></p></div></SiteChrome>;
}
