# Mehfil: legal review pack

Prepared 26 December 2026 for review by counsel before launch. It describes what the product does with personal data and money today, how it works in practice, and the questions we need answered. It is a factual description by the product team, not legal advice. The live policy texts are at `/legal/terms`, `/legal/privacy`, `/legal/cookies`, `/legal/guidelines` and `/legal/host-rules`, and the grievance form is at `/grievance`.

## 1. The product in brief

Mehfil is a web app (installable on phones) for small in-person gatherings in Indian cities: board games, supper clubs, walks, reading circles and similar, typically 2–20 people including the host.

- Anyone with an Indian mobile number can sign up. Sign-in uses a one-time code sent by SMS; there are no passwords.
- Guests browse gatherings, ask to join (the host approves, or places are confirmed automatically), get a QR entry pass, and talk to the group in a private chat room.
- To host, a person verifies their identity with Aadhaar through DigiLocker. Verification makes them a host; there is no manual review.
- Gatherings are free or "pay at the venue": Mehfil shows the host's price but takes no payment and charges no fee. Online payment is planned (section 7).
- Guests can bring one friend (+1) where the host allows; the friend joins with their own account.

## 2. Personal data we hold

| Data | From whom | Why | Who can see it | How long |
|---|---|---|---|---|
| Phone number | Everyone (sign-in) | Account access | Only the person; never shown to others | Until account deletion |
| Name, email, date of birth | Everyone (profile, required to join or host) | Hosts see who is asking to join; email updates; age limits on gatherings | Name: everyone (first name and last initial on public pages; full name to hosts of gatherings they ask to join). Email and date of birth: only the person | Until account deletion |
| Social profile usernames (Instagram, Snapchat, LinkedIn, X) | Optional | Help people who met at a gathering stay in touch | Everyone, including signed-out visitors (product decision); hidden from someone the person has blocked when signed in | Until removed or account deletion |
| Photo, "about me" (160 characters), interests | Optional | A profile others can recognise | Everyone, including signed-out visitors (product decision; may later be limited to followers) | Until removed or account deletion |
| Aadhaar-derived identity data | Hosts only, with consent | Verify hosts; stop one Aadhaar backing several host accounts | Name on Aadhaar and masked number (last four digits): the person. A one-way keyed code of the DigiLocker account id: no one | Until account deletion; the one-way code is kept 180 days after deletion (section 5) |
| Requests to join: introduction, answers to the host's questions, status | Guests | Hosts decide who joins | The guest and that gathering's host | Until account deletion (the guest's or the host's) |
| Gathering details, including exact address and optional map pin | Hosts | Run the gathering | Address and pin: the host, and confirmed guests on the gathering day only; everything else is public | Until the host's account is deleted |
| Chat messages | Members of a gathering's room | Coordination before and on the day | The host and confirmed guests of that gathering | Deleted 3 days after the gathering, unless a pending safety report concerns the room |
| Attendance (check-in) | Hosts at the door | Entry; feedback is limited to people who attended | The host; "attended N gatherings" is shown on profiles | Until account deletion |
| Ratings and feedback | Hosts and checked-in guests | Trust signals | Individual ratings: never shown. An average appears on a host's listings only from three ratings, counting a rating only once both sides have rated or a week has passed | Until account deletion |
| Follows, blocks | Everyone | Hear about hosts' new gatherings; keep away unwanted contact | Follows: the follower (hosts see a count only). Blocks: only the person who blocked | Until undone or account deletion |
| Safety reports (about a gathering or a person) | Everyone | Moderation | Our team only; the reported person is not told | Kept after either account is deleted, without the deleted account, with a short note of what it concerned |
| Grievances (public form, no account needed) | Anyone | Statutory grievance handling | Our team only | Not yet defined (question 9) |
| Notifications and email/phone delivery details | Everyone | Tell people about decisions, waitlist changes, cancellations, reminders | Only the person | Notification records: 120 days. Phone delivery addresses: until notifications are turned off or the person signs out |
| Host's UPI ID | Hosts of priced gatherings | So confirmed guests can pay the host directly | Only guests with a confirmed, unpaid place at that host's gathering (and the host) | Until changed or account deletion |
| Payment record: amount owed, deadline, the 12-digit UPI reference (UTR) the guest enters, when the host confirmed it or a refund | Guests and hosts of priced gatherings | Show both sides where a payment stands; release unpaid places; track refunds owed | The guest and that gathering's host only | Until account deletion (the guest's or the host's) |
| Technical rate-limit records | Everyone | Prevent abuse (reports, follows, blocks, uploads, data downloads) | No one (internal) | 2 days |

On the person's own device, the app keeps a copy of their upcoming confirmed gatherings and passes (including, on the day, the address) so it works without signal; it is removed after the gathering and on sign-out. See `/legal/cookies`.

## 3. Service providers (processors)

| Provider | What it does | Data it handles | Where |
|---|---|---|---|
| Supabase | Database, sign-in, file storage, live chat updates | All data above | Region chosen when the project is created (to confirm; we recommend India, ap-south-1) |
| Vercel | Hosts the website and API | Data passing through requests; logs | Region to confirm (we recommend matching the database) |
| Twilio (via Supabase) | Sends sign-in codes by SMS | Phone numbers, codes | Twilio's network |
| DigiLocker / API Setu (or an authorised KYC intermediary) | Aadhaar-based identity verification | The host's DigiLocker account, name and Aadhaar details during verification | Government of India infrastructure |
| Google (Gmail SMTP) or Resend, whichever is configured; Gmail at launch | Sends emails | Email address, email content (never exact addresses) | Google: global data centres; Resend: United States by default (to confirm) |
| Google, Apple, Mozilla, Microsoft push services | Deliver phone notifications | Notification title and text | Their networks |
| Google Maps | Map on gathering pages, address search for hosts | The venue's map position when a host or confirmed guest views it | Google |
| Sentry | Error monitoring | Technical error reports, server request timings (1 in 10 requests) and server warning logs; configured to exclude names, contact details, messages, sign-in tokens, request contents and link codes. Sentry derives an approximate city from the sender's IP unless IP storage is turned off in project settings | United States (us.sentry.io) |

## 4. People's rights in the product

- **Access and portability:** "Download my data" in the profile gives a JSON file of everything held about the account.
- **Correction:** the profile can be edited at any time.
- **Erasure:** "Delete my account" in the profile, effective immediately (details in section 5).
- **Consent withdrawal for communications:** per-category email and phone notification settings, a one-click unsubscribe in every email.
- **Grievance:** the public form at `/grievance`, which stores the complaint privately and returns a reference number.

## 5. Account deletion: what happens

In one transaction: upcoming gatherings the person hosts are cancelled and their guests are told; their places and requests are given up (the next person on each waitlist moves up); safety reports they made or that mention them are kept without their account, with a note of what they concerned; then their profile, photo, requests, messages, reviews, notifications, follows, blocks and identity verification are deleted, followed by their photos, cover images and sign-in. Deletion is refused only while a gathering they host is under way with guests checked in.

For hosts, the one-way code derived from their DigiLocker account id is kept for 180 days so the same Aadhaar cannot immediately verify a new host account (for example after being removed for safety reasons). The Aadhaar number itself is never stored.

## 6. Aadhaar handling

Hosts give consent on screen before being sent to DigiLocker (OAuth 2.0 with PKCE; the session is bound to the browser and expires after 10 minutes). We store only the name as it appears on Aadhaar, the last four digits, and a keyed one-way code of the DigiLocker account id. We never store the full Aadhaar number, the e-Aadhaar document, or a photograph. Verification has not yet run against live DigiLocker; the requester agreement or intermediary is still to be arranged.

## 7. Money

Mehfil does not collect, hold or pass on money. For a priced gathering, the guest pays the host directly by UPI, to the UPI ID the host entered, once their place is confirmed. The app builds a standard UPI payment link and QR code (payee, amount, and a short note such as "MEHFIL 3F9A2C" so the host can match it). Mehfil cannot see the payment: it records only what the two people say. The guest enters the 12-digit UPI reference (UTR), and the host marks it received or not received.

- **Deadline.** Payment is due within 24 hours of the place being confirmed, and no later than 24 hours before the gathering; close to the gathering it is 2 hours (ending at least an hour before the start). Unpaid places are released automatically to the waitlist, and both sides are told. A place where the guest has entered a reference is never released automatically. A guest who paid right at the deadline can still enter their reference for 30 minutes afterwards: they get the place back if it is still free, otherwise the host owes them a refund.
- **Refunds.** The host owes a full refund if a guest who paid gives up their place more than 24 hours before the start, if the host removes them, or if the host cancels the gathering. There is no refund for giving up a place within 24 hours. Mehfil tracks refunds owed and reminds the host, and the host marks each refund sent, but Mehfil cannot make or force the refund.
- **No fee.** Mehfil takes no platform fee, and there is no payment gateway.

## 8. Safety features relevant to liability

Exact addresses are hidden until the day and only shown to confirmed guests; identity verification for hosts; private reports with a review queue; blocking; host removal of messages and guests; "women only" and "students only" gatherings rely on the guest's own declaration, which the host rules say Mehfil cannot verify. Reports and grievances are currently reviewed manually; there is no on-call process or alerting yet.

## 9. Questions for counsel

1. **Minimum age.** Mehfil does not set a minimum age to sign up; date of birth is collected and gatherings can be limited to 18+ or 21+. Under the DPDP Act, processing the data of anyone under 18 needs verifiable parental consent. Should Mehfil be 18+ only (refusing sign-up below 18 by date of birth), or support minors with parental consent? Which is defensible given in-person meetings with strangers?
2. **DPDP Act and Rules.** Which obligations apply to us now, and on what timeline? Is our notice, consent and withdrawal design adequate, and do we need a separate consent notice at sign-up (today there is a link to the policies, but no explicit consent step)?
3. **Grievance officer.** The grievance page names a contact person. Do the IT Rules require a formally appointed grievance officer for us, with published name, email and postal address, and what response times must we commit to?
4. **Aadhaar.** Is DigiLocker-based verification with the data we keep (masked number, name, keyed one-way code) compliant with the Aadhaar Act and regulations for a private platform? Do we need to be a registered requester, or should we use a licensed KYC intermediary?
5. **Retaining the identity code for 180 days after deletion.** Is this justifiable (fraud and safety prevention) and adequately disclosed?
6. **Retaining safety reports after account deletion,** without the account but with a note of what they concerned. Is this lawful, and for how long may we keep them?
7. **Public profiles, photos and social handles.** Profiles, including photos and any Instagram, Snapchat, LinkedIn or X usernames people add, are visible to anyone, including signed-out visitors. Is that acceptable with the current notice, or should it require an explicit choice?
8. **Women-only and students-only gatherings.** Are self-declared eligibility filters lawful, and is our disclaimer sufficient?
9. **Grievance and report records.** How long must or may we keep complaints submitted through the public grievance form?
10. **Cross-border transfers.** Several processors (Google or Resend for email, Sentry, push services) are outside India. Is this permitted under the DPDP Act, and what must the notice say?
11. **Liability for in-person meetings.** Are the terms, guidelines and host rules adequate given that strangers meet at private venues? Should we add a waiver, an assumption-of-risk clause, or host warranties?
12. **Direct UPI payments to hosts (section 7).** Since Mehfil never touches the money, are we outside the RBI payment aggregator rules? What must the terms say about Mehfil's role, refunds and disputes, given Mehfil can't enforce a refund? Do hosts collecting money for gatherings raise GST or income-tax points we should tell them about? Is showing a host's UPI ID (which can reveal their phone number or bank-registered name) to confirmed guests adequately disclosed?
13. **Room message retention.** Is deleting room messages 3 days after the gathering (kept while a related report is pending) appropriate, and adequately disclosed?

## 10. What we will update after review

The policy texts in `app/legal/[slug]/page.tsx`, the grievance page contact details, any consent step at sign-up, and the retention periods above, which are set in the database migrations and documented in `docs/backend-operations.md`.
