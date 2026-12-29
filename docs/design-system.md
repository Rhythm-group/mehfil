# Mehfil design system

Photos bring the colour, Mehfil brings the punch. Hosts upload whatever is on their phone, so the interface stays neutral and gets its character from type, one orange and the date block.

The colours and type cover the whole app. The landing page, Discover, the gathering page, joining, the ticket, signing in, first-time setup, your own profile, people's profiles, My gatherings, the bell, the room, feedback, becoming a host, connecting Razorpay, creating and editing a gathering, Host studio, guest lists, the door and sharing use the new layouts. The report forms, unsubscribing and the legal pages still use the older `.live-*` layouts in `app/globals.css`.

## Rules

1. **One orange action per view.** Other buttons are quiet. Orange also marks the places left on a gathering card (a full one stays plain) and covers without a photo.
2. **Text on orange is dark.** White on `#ff5c22` is about 3:1 and fails. For orange text on a page, use `--text-accent`.
3. **No text on photos.** Title, price and places left sit below. The date block has its own solid background.
4. **No filters on photos.** Faces, skin and food should look real.
5. **Works from 360px.** No sideways scroll, and tap targets of at least 44px.
6. **Uses the whole window.** Every page runs from the logo on the left to the menu on the right (`--gutter`), with no box in the middle. Wider windows get more gathering cards, not bigger ones: about 230 to 290px each.
7. **Say when content is an example.** Never show made-up gatherings as real.

## Where things are

| Piece | File |
|---|---|
| Colour, radius and spacing tokens | `app/design.css`, on `.mf-root` and `.live-shell` |
| Buttons, chips, cards, seat dots, faces | `app/design.css`, scoped to `.mf` |
| Header, phone bar and redesigned app screens | `app/app.css` |
| Large screens, 1200px and up | `app/wide.css` |
| Short floating messages | `components/live/Notice.tsx` |
| Typeface: Archivo, with its width axis | `components/ui/fonts.ts` |
| Footer, on every page | `components/ui/SiteFooter.tsx` (`big` on the landing page) |
| Logo: the "h" is a chair, a seat saved for you | outlines in `lib/logo.ts`, shown by `components/ui/Wordmark.tsx` |
| App icon: two chairs facing each other | `public/icons/chairs*`, `public/favicon.ico` (a changed icon needs a new file name, phones keep the old one) |
| Cover and date block | `components/ui/Cover.tsx` |
| Gathering card | `components/ui/GatheringCard.tsx` |
| Join sheet, "You're in", faces | `components/live/JoinSheet.tsx`, `YoureIn.tsx`, `Faces.tsx` |
| Signing in, first-time setup | `components/live/SignIn.tsx`, `ProfileSetup.tsx`, rules in `lib/sign-in.ts` |
| Today card | `components/live/TodayCard.tsx` |
| My gatherings: groups, statuses, what a guest gets back | `lib/plans.ts` |
| The room: links in messages, why a room is closed | `lib/room.ts` |
| Asking before something that can't be undone | `components/live/ConfirmAction.tsx` |
| Which screen uses each endpoint | `tests/endpoints.test.ts` |
| Share card and saved pass images | `lib/share-image.ts` |

Wrap a redesigned screen's content in `className="mf"`. Components use the role tokens (`--surface-base`, `--action`), never the `--p-*` primitives.

## Large screens

Extra width becomes another column or a bigger photo. It never becomes longer lines (text stays under about 68 characters) or empty sides.

- Two steps: 1200px and 1400px. All of it is in `app/wide.css`; phone and tablet layouts stay in `app/app.css` and `app/landing.css`.
- What you read goes on the left, what you do goes on the right: gathering, ticket, room, guest list, feedback and report form.
- From 1200px the ticket lies on its side, with the QR code on a stub at the right.
- Don't add a `max-width` with automatic margins to a page. Dialogs are the only thing in the middle.

## Short messages

"Saved", "Welcome back" and problems use one floating message (`components/live/Notice.tsx`), sent with `setNotice` or `showError`. After signing out, the landing page shows it too (`Goodbye.tsx`).

- It never pushes or covers a whole row: a small dark box at the bottom left, or under the logo on phones where the bottom has the menu.
- It leaves by itself: about 5 seconds, longer for long text, 8 seconds or more for problems. It waits while pointed at, focused, or when the tab is hidden.
- Only two stay until closed, because nothing else on the page shows them: the first load failing, and door check-ins that couldn't be recorded.

## Motion

One idea: things arrive and take their seat. It lives in `app/motion.css`, with no library.

- Text moves or is uncovered. It never fades, so it can always be read.
- With "reduce motion" on there is none, and without scripts everything simply shows.
- On the landing page, mark an element `data-arrive` and `Arrivals.tsx` plays it once when it scrolls into view.
- Anything that keeps moving by itself needs a pause button, stops when out of view, and must not shift the page (`Hero.tsx`).
- The common questions are a chat (`Questions.tsx`): a reply springs out of its corner. They stay `<details>`, so they work without scripts.
- In the app, move only what has just happened (a new notice, a ticket opening, the tab you picked), and keep it under half a second.
- The ticket unfolds along its tear line and can be scanned within about a second. Once the host checks the guest in, the stub tears and stays hanging. Around the gathering, `PassView` asks every 8 seconds so this happens by itself.
- Never put `transform` or `translate` on a whole screen: it breaks the bars fixed to the bottom on phones.

## Signed out and signed in

- Signed out, the landing page is the only place to browse. Its "Coming up" section has the search, city and category filters. `/events` sends people there.
- Signed in, people go straight to Discover, which uses the same `FeedBrowser` and `useFeed`. From 1000px its filters sit in a column on the left (`aside`) and the gatherings use the full window; below that they are a row to swipe.
- Without an account, the app's header shows only the logo and "Sign in".
- With nothing on anywhere, the page asks for a first host and shows labelled examples.

## Forms

- Use `.mf-group`, `.mf-field`, `.mf-input`, `.mf-hint` and `.mf-error`. Labels are always visible, and an error sits under its own field in plain words.
- Say next to a personal field who will see it, and check that it is true.
- Never show a service's own error text.
- Group a person's details by who can see them: "What people see" and "Only you see".
- A long form offers to save only once something changed (`ProfileForm`). The save bar takes the navigation's place on phones.
- `.mf-picks` is for picking several, `.mf-switch` for settings that save straight away.
- Signing in and setup hide the navigation and the bell, so there is one thing to do. Its spread of photos (`.si-photo`) is the only place photos tilt and overlap.

## My gatherings

- Order: today, payments due (nearest deadline first), coming up, waiting for an answer, past and closed. Each gathering appears once.
- A gathering the host cancelled stays under "Coming up" until its day, because someone may be counting on it.
- The orange button is today's entry pass, or else the payment due soonest. The rest are quiet.
- Past gatherings without a photo get a grey cover. Orange is for what's ahead.
- The Today card is dark in both themes.

## The room

- On phones it fills the screen, and the message box takes the navigation's place. `--view-top` and `--view-height` follow the space above the keyboard.
- Details take the chat's place below 960px and sit beside it above that.
- When little height is left, the pinned message shrinks to one line and quick messages hide (`@container` on `.rm-chat`).
- Your own messages are dark. Orange is only for the send button.
- Never show an empty room when messages failed to load.
- Links in messages show their full address.

## Someone's profile

- Two columns on larger screens: who they are and what you can do on the left, what they do on the right.
- Their track record is a sentence (`hostingFacts`), not a row of numbers. It says only what is known: no rating until there are 3.
- Follow is the orange button. Report and block sit under a visible "Report or block" button; blocking says what happens first.
- Reporting starts with tapping a reason (`lib/report-reasons.ts`). Words are optional, except for "Something else". Any message from someone else in a chat can be reported from its three dots, even a deleted one.
- Only the server can say someone doesn't exist. Any other failure offers "Try again".

## Feedback

- Stars are dark, not orange. Only the person being rated shows a "Send rating" button, so there is one orange action.
- `feedbackClosed` says why there is nothing to rate, and mirrors the checks in `addReview` on the server.
- Say who sees a rating before it is sent. A guest's rating is seen only by that guest, after they rate the host. A host's counts in the average on their profile, once both have rated or a week has passed.

## Becoming a host

- `HostStart` shows two steps with the current one open: your details, then your first gathering. It covers signed out and an unfinished profile, on `/host` and `/create`.
- Hosts' IDs are not checked. Never show a tick, a "verified" label or wording that suggests they are; point to past gatherings and ratings instead.
- "Not open yet" is only for when the server says so. A failed check offers "Try again".
- Going to Razorpay from the create form saves the draft first and brings the host back to the same step.
- Any button that leaves for another site uses `useReturned`, so it works again after pressing Back.

## Creating and editing a gathering

- `CreateView` is one form in five steps (`SECTIONS` in `listing.ts`). Larger screens show the card it becomes beside it; phones show the cover on step 1 and the card on the last step.
- Fields on the place step are grouped by who sees them: everyone, or only confirmed guests on the day.
- Nothing typed is lost. Continue saves a draft, a draft then saves itself, and leaving keeps the form in this tab for an hour (`keepUnfinished`). If a save fails, say so by the buttons.
- `validateSection` catches problems on the form. `publishProblem` puts the server's remaining refusals in our words, next to the field. A new refusal in `mehfil_edit_event` needs a line there; a test checks.
- Once people have asked to join, say what can't change before the host tries, and who will be told before they save.

## Before something that can't be undone

Use `ConfirmAction`, not `window.confirm`. It says in place what happens to the person's spot, their +1 and their money. `leavingRefund` mirrors the refund rule in the database, so change both together.

## Phones

- The navigation is a floating bar at the bottom. It hides while someone types.
- On a gathering, the price and action take the bar's place, so there is only ever one bar.
- Joining opens as a sheet from the bottom. Errors show inside the sheet.
- On short phones the ticket hides the bar, so the QR and code are in view at the door.

## Orange moments

Pages are plain. There are no colour gradients anywhere.

Two screens are allowed to be orange from edge to edge: "You're in" and the ticket. "You're in" appears once per place, and only when the host has said yes and nothing is left to pay.

## What we promise

- Say "Ask to join" when the host approves guests, "Count me in" only when places are confirmed straight away.
- The exact address appears on the day, for confirmed guests.
- Names and faces of guests are shown only to people who are in.

## Type

Headlines are Archivo at weight 850 and 80% width, with tight tracking and 0.95 line height. Everything else is Archivo at normal width, 16px or larger for body text and never below 13px.

## Covers

`Cover` is the only way to show a gathering's photo.

| Upload | What people see |
|---|---|
| Wide photo | Cropped to 4:3 |
| Tall photo or poster | Shown whole, on a blurred copy of itself |
| Missing or broken | A real photo of that kind of gathering (`lib/cover-photos.ts`), picked by category and by words in the title. The gathering page says it's an example |
| Nothing loads | An orange cover with the category name |

Every photo we add needs a free licence and an entry in `lib/photo-credits.json`. People are shown by their own photo or their initials, never by someone else's face.

## Plain pages and emails

Policies, credits, the report form, email links and "page not found" share the `.pg` styles and `SiteChrome`. Reports about a person or a gathering use `components/live/ReportForm.tsx`; the public form is `GrievanceForm.tsx`. When something fails to send, what the person wrote stays.

Every photo in the app has an entry in `lib/photo-credits.json`, with the file it credits.

Emails use one layout (`server/production/email-templates.ts`) with system fonts, one orange button with dark text, and inline styles, because many email apps ignore stylesheets.

## Themes

The landing page is always light. The app follows the person's choice through `data-theme` on `.live-shell`.

## Host studio

- **The overview starts with what's waiting.** Requests and refunds link straight to the gathering they belong to. A section with nothing in it isn't shown. Rows are the ones from My gatherings (`.mg-row`).
- **One gathering, one page** (`HostGathering`, `/host?event=`). Refunds, then people asking, then who's going, then the waitlist. Inviting and cancelling sit to the side.
- **Say what it does first.** Removing, declining, cancelling and marking money paid all go through `ConfirmAction`, with the consequences worked out from the real guests (`cancelMeans`, `removeMeans` in `lib/hosting.ts`). `calm` is for steps that are fine to take and only need a second look.
- **`mf-btn--strong` for repeated answers** ("Say yes", "Check in"), so the page keeps one orange button.
- **The door** (`CheckinView`) is read at arm's length: a huge count, one orange "Scan a pass" at the thumb, and an answer that stays in view. The guest list stays in alphabetical order, so nobody moves while the host is looking for them. Without signal it keeps working and says what isn't synced yet.
- **Refusals from the server** go through `hostProblem`, never as they came.
