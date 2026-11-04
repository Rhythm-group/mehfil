# Mehfil — Design System & Architecture Specification

> **Document Status**: Final Design Specification  
> **Target Platform**: Next.js 16 (React 19) Static Export Application  
> **Brand**: Mehfil (Small, curated, alcohol-free gatherings across Indian neighbourhoods)  
> **Primary Rule**: Pure white background (`#FFFFFF`) across all views, replacing the beige/cream tones from the references while preserving high-contrast editorial typography, floating photo scatter compositions, whimsical interactive elements, and horizon crowd silhouettes.
j
---

## 1. Project Analysis & Visual Synthesis

### 1.1 Existing Project Overview
**Mehfil** is a local-first web application designed for discovering, joining, hosting, and verifying intimate, alcohol-free gatherings across Indian cities (Pune, Mumbai, Bengaluru, Delhi, Hyderabad, Chennai, Kolkata, and 500+ Indian towns).

Key architectural capabilities in code:
- **Zero-backend privacy**: Operates via reactive browser storage (`localStorage`) and URL hash routing (`#discover`, `#event`, `#room`, `#pass`, `#scanner`, `#reviews`, `#dashboard`, `#create`, `#account`).
- **Safety & Verification**: Explicit alcohol-free declaration, host approval workflows, eligibility questionnaires, and safety guardrails.
- **Progressive Disclosure**: Secret gathering address revealed only on event day via a time-gate (simulated by demo clock).
- **Physical Verification**: Cryptographic QR entry passes verified on-site by hosts using a live WebRTC camera scanner.
- **Dual-Blind Reputation**: Both guest and host submit feedback privately; reviews unlock simultaneously only after both parties have submitted.

### 1.2 Reference Analysis & Translation

| Reference Source | Original Inspiration | Translation into Mehfil | Key Visual Mechanics |
| :--- | :--- | :--- | :--- |
| **Hero Reference** *(Attached Image / Editorial Gallery)* | High-fashion editorial scatter: *"Find Inspiration Wherever You Are & BE YOUR OWN MUSE"* on warm cream background with floating model photos. | **Hero Section**: *"Find Gatherings Wherever You Are & GATHER IN GOOD COMPANY"*. Pure white backdrop with floating candid photo cards (chai cups, carrom boards, vinyl turntables, morning parks, chess players). | - Massive high-contrast serif display font<br>- Subtitle with wide tracking uppercase<br>- Scattered floating photo cards at varied aspect ratios (1:1, 3:4, 16:9)<br>- Minimalist hyphenated labels (`— CHAI BY DUSK`, `— VINYL NOSTALGIA`, `— SUNRISE TRAIL`)<br>- Gentle floating parallax drift |
| **Footer Reference** *(Pin 596375175638595665 / Bruegel Wien)* | Kunsthistorisches Museum Wien exhibition poster: *"Once in a Lifetime"* with architectural serif typography and a horizontal bottom parade of diverse characters. | **Footer Section**: Dramatic horizon line of community silhouettes/people resting along the bottom border, beneath monumental editorial serif headline *"ONCE IN A LIFETIME, EVERY WEEKEND"*. | - Architectural monument typography (`Once in a Lifetime`)<br>- Panoramic bottom-anchored crowd silhouette/parade<br>- Museum-grade bibliographic coordinates and city credits<br>- Pure white backdrop for stark graphic presence |
| **Rest of Website Reference** *(Pin 675188169180449251 / Flowery Playground)* | Creative coding digital garden: *"Playground"* with subtle dot grid, whimsical flower cluster, retro OS-style window card (`- ×`), and organic green pill badge. | **Browse Feed, Cards, Modals, Rooms, Pass & Host Studio**: Whimsical tactile digital playground layered over a crisp dot-matrix white canvas. | - Subtle dot-matrix grid (`#E5E5E5` dots at 24px pitch on `#FFFFFF`)<br>- Retro floating window cards with `- ×` controls for house rules, host messages, and passes<br>- Organic wobbly pebble badges (e.g. *"Host approved"*, *"1 spot left"*)<br>- Floral asterisk motifs (`✳`) & scattered geometric blooms<br>- Italicized serif headings paired with clean modern body sans |

### 1.3 The Pure White Canvas Transformation
In all three references, the designers utilized vintage cream/beige tones (`#F5EFEB`, `#F4EFEA`, `#EFECE6`). In accordance with the project specification:
- **Canvas Base**: Shifted strictly to `#FFFFFF` (Pure Crisp White) and `#FAFAFA` (Soft White for card surfaces).
- **Contrast Strategy**: Since pure white lacks the natural warm tint of beige, depth is achieved through:
  1. **Subtle Dot Matrix**: A micro dot grid pattern (`radial-gradient`) in faint mist gray (`#E8E8E8`) at 24px intervals.
  2. **Hairline Precision**: 1px crisp borders in `#EAEAEA` and `#E0E0E0`, paired with solid ink lines (`#1A1A1A`) on active/interactive elements.
  3. **Rich Ink Typography**: High-density neutral blacks (`#111111`) rather than washed-out grays, giving crisp editorial authority.
  4. **Cultural Warm Accents**: Warm terracotta (`#C85A32`), chai clay (`#B26744`), marigold (`#E59B2B`), and forest sage (`#2E4732`) provide warmth on the white background.

---

## 2. Design Tokens & Visual Foundations

### 2.1 Color Palette
```css
:root {
  /* Canvas & Surfaces (Strictly White & Off-White) */
  --canvas-bg: #FFFFFF;
  --surface-primary: #FFFFFF;
  --surface-secondary: #FAFAFA;
  --surface-elevated: #FFFFFF;
  --surface-tinted: #F7F7F7;

  /* Ink & Typography */
  --ink-primary: #111111;       /* Main headlines, high-contrast serif */
  --ink-secondary: #383838;     /* Subheadings, body copy */
  --ink-muted: #6B7280;         /* Captions, metadata, helper text */
  --ink-faint: #9CA3AF;         /* Placeholder, disabled states */

  /* Architectural Lines & Grid */
  --border-hairline: #EEEEEE;
  --border-subtle: #E2E2E2;
  --border-strong: #1A1A1A;
  --dot-grid: #E5E5E5;

  /* Cultural Accent Hues (Mehfil Gathering Palette) */
  --accent-terracotta: #C85A32; /* Urgency, hot chai, sunset meets */
  --accent-sage: #2E4732;       /* Nature, verified host, parks */
  --accent-marigold: #E59B2B;   /* Celebration, open gathering, weekend */
  --accent-indigo: #23395B;     /* Night vinyl, deep study, chess */
  --accent-rose: #D96B82;       /* Whimsical floral details */

  /* Status Colors */
  --status-approved: #2E4732;
  --status-pending: #C85A32;
  --status-closed: #6B7280;
}
```

### 2.2 Typography Hierarchy
The typographic character pairs high-contrast literary editorial serifs with crisp, hyper-legible neutral grotesque sans-serifs, punctuated by cursive italic flourishes and spaced uppercase tracking:

| Role | Font Family | Size (Desktop / Mobile) | Weight / Style | Letter Spacing | Use Cases |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Monument Hero** | `'Instrument Serif', Georgia, serif` | ` clamp(48px, 7vw, 104px)` | 400 Regular | `-0.035em` | Main hero title, footer monument statement |
| **Display Title** | `'Instrument Serif', Georgia, serif` | `clamp(32px, 4.5vw, 54px)` | 400 Regular / Italic | `-0.025em` | Gathering detail titles, section headlines |
| **Expressive Subtitle** | System Sans / `'Inter'` | `11px - 13px` | 700 Bold Caps | `+0.22em` | `& GATHER IN GOOD COMPANY`, `— CHAI BY DUSK` |
| **Whimsical Italic** | `'Instrument Serif', Georgia, serif` | `18px - 26px` | 400 Italic | `0` | Floating window quote, handwritten notes |
| **Body Primary** | `system-ui, -apple-system, sans-serif` | `15px / 1.65` | 400 Regular | `-0.01em` | Gathering descriptions, rules, bio |
| **Card Data / Badges**| `system-ui, -apple-system, sans-serif` | `12px - 13px` | 600 SemiBold | `+0.01em` | Date, price, neighbourhood, capacity pills |

### 2.3 Dot-Matrix Canvas & Shadows
```css
/* Subtle White Canvas Dot Matrix */
.canvas-grid {
  background-color: var(--canvas-bg);
  background-image: radial-gradient(var(--dot-grid) 1px, transparent 1px);
  background-size: 24px 24px;
  background-position: 0 0;
}

/* Tactile Retro Drop Shadows */
--shadow-retro-window: 6px 6px 0px rgba(17, 17, 17, 0.08);
--shadow-hover-card: 0 16px 36px -12px rgba(0, 0, 0, 0.09);
--shadow-floating-hero: 0 20px 40px -15px rgba(0, 0, 0, 0.12);
```

---

## 3. Hero Section: Floating Editorial Gallery

### 3.1 Inspiration & Layout Structure
Inspired directly by the attached hero reference (`media_1793820670724_4ce2c343.jpg`), the hero section replaces the single static card with a dynamic, multi-card scatter gallery floating around a majestic, centered editorial statement.

```
+---------------------------------------------------------------------------------------+
|  [Card 1: Butterfly/Tea]                       [Card 4: Acoustic Band]                |
|      (top-left)                                     (top-center)       [Card 5: Solo] |
|                                                                         (top-right)   |
|                 [Card 2: Studio Portrait]                                             |
|                     (upper mid-left)                                                  |
|                                                                                       |
|                         Find Gatherings                                [Card 6: Girl] |
|                         Wherever You Are                                (mid-right)   |
|                                                                                       |
|                              & GATHER IN GOOD COMPANY                                 |
|                                                                                       |
|  [Card 3: Carrom Board]                                                               |
|       (mid-left)                               [Card 8: Morning Walk]  [Card 9: Pass] |
|                         [Card 7: Chess Match]       (lower-center)      (lower-right) |
|                              (bottom-mid)                                             |
+---------------------------------------------------------------------------------------+
```

### 3.2 Anatomy of the Hero Section

1. **Central Lockup (Fixed Focal Core)**:
   - Primary Headline:
     ```html
     <h1 class="hero-editorial-title">
       Find Gatherings<br />Wherever You Are
     </h1>
     ```
     Rendered in monumental serif font (`clamp(52px, 8vw, 110px)`), letter spacing `-0.035em`, line height `1.02`.
   - Subtitle:
     ```html
     <p class="hero-editorial-sub">& GATHER IN GOOD COMPANY</p>
     ```
     Small uppercase tracked text (`12px`, tracking `0.22em`, color `#6B7280`).
   - Quick Action Bar: A discreet floating city-switch pill nestled directly under the subtitle (`"Exploring Pune — 14 gatherings this weekend ▾"`).

2. **The Floating Photo Scatter Array**:
   - 9 to 11 curated photo cards positioned at precise viewport percentage coordinates (`left`, `top`), with varying sizes and aspect ratios.
   - Zero bulky card containers; clean photograph cuts with crisp edges and soft elevation (`box-shadow: 0 12px 30px -8px rgba(0,0,0,0.1)`).
   - Real local images from `public/images/`:
     - Card 1 (Top Left, 8% L, 12% T): Cutting Chai in clay cups (`pune-chai.webp`, ratio 4:5, with caption `— KULLAD CHAI`).
     - Card 2 (Upper Left, 24% L, 20% T): Carrom night in Mumbai (`pune-carrom.webp`, ratio 1:1, caption `— BOARD & STRIKER`).
     - Card 3 (Far Left, 4% L, 55% T): Park garden stroll in Bengaluru (`park.webp`, ratio 3:4, caption `— SUNRISE TRAIL`).
     - Card 4 (Top Center, 54% L, 10% T): Vinyl record turntable (`vinyl.webp`, ratio 4:5, caption `— 33 RPM SESSIONS`).
     - Card 5 (Top Right, 82% L, 8% T): Evening rooftop guitar gathering (`pune-music.webp`, ratio 16:9).
     - Card 6 (Mid Right, 88% L, 42% T): Casual chess game in cafe (`pune-chess.webp`, ratio 3:4, caption `— CHESS ON DECK`).
     - Card 7 (Bottom Mid-Left, 38% L, 78% T): Cozy board games table (`board-games.webp`, ratio 4:3, caption `— CATAN & CHAI`).
     - Card 8 (Bottom Center, 60% L, 82% T): Weekend badminton meet (`pune-badminton.webp`, ratio 1:1).
     - Card 9 (Bottom Right, 78% L, 68% T): Silent coding & study session (`pune-coding.webp`, ratio 3:4, caption `— CO-WORKING SATURDAYS`).

3. **Minimalist Editorial Hyphen Annotations**:
   - Small typography placed beneath select cards:
     ```html
     <div class="card-caption">
       <span class="em-dash">—</span> BUTTERFLY
     </div>
     ```
   - Font: `9px - 10px`, all-caps, tracking `0.18em`, ink gray `#71717A`.

4. **Floating Dynamics & Micro-Interactions**:
   - **Continuous Gentle Drift**: Subtle CSS floating animation (`translateY(0px)` to `translateY(-12px)`) with staggered `animation-delay` (0s, 0.8s, 1.4s, 2.1s) and alternating durations (6s to 9s).
   - **Mouse Parallax**: Gentle 3D gyro/mouse-move shift using CSS custom properties (`--mouse-x`, `--mouse-y`) to provide layered depth between central typography and outer images.
   - **Interactive Hover & Click**: Hovering a card lifts it slightly (`translateY(-6px) scale(1.03)`), highlights the caption, and clicking jumps directly to that gathering or category filter.

5. **Responsive Fallback (Tablet & Mobile)**:
   - On screens `< 900px`, the floating scatter gracefully collapses into an editorial horizontal carousel with edge fade, with the monumental title centered cleanly above it.

---

## 4. Footer Section: The Horizon Crowd Parade

### 4.1 Inspiration & Layout Structure
Inspired by Pinterest Pin `596375175638595665` (Pieter Bruegel "Once in a Lifetime" exhibition poster):
- A monumental architectural statement across the footer.
- A distinctive horizontal bottom panorama of diverse community members, friends, and creators standing and sitting shoulder-to-shoulder along the baseline.
- Crisp museum-grade metadata, links, and system actions arranged symmetrically on pure white.

```
+---------------------------------------------------------------------------------------+
|  mehfil✳                     Pune · Mumbai · Bengaluru · Delhi · Hyderabad            |
|  -----------------------------------------------------------------------------------  |
|                                                                                       |
|                     ONCE IN A LIFETIME,                                               |
|                       EVERY WEEKEND.                                                  |
|                                                                                       |
|  [About Mehfil]            [Safety Boundaries]             [Demo Actions]             |
|  Small curated circles     Alcohol-free environments       Reset browser demo state   |
|  Neighbourhood hosts       Dual-blind guest reviews        Switch host / guest mode   |
|  Photo credits archive     Address revealed on day-of      Local storage data policy  |
|                                                                                       |
|  ===================================================================================  |
|  _/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_/\_  |
|  (Horizontal silhouette montage of gathering attendees chatting, chai in hand)        |
+---------------------------------------------------------------------------------------+
```

### 4.2 Anatomy of the Footer Section

1. **Top Coordinate Bar**:
   - Left: Wordmark `mehfil` with the floral asterisk `✳`.
   - Right: Clean typographic list of active gathering hubs: `Pune · Mumbai · Bengaluru · Delhi · Hyderabad · Kolkata · Chennai`.
   - Styled with a fine hairline divider (`1px solid var(--border-hairline)`).

2. **Monumental Statement Headline**:
   - Text:
     ```html
     <div class="footer-hero-headline">
       Once in a Lifetime,<br />Every Weekend.
     </div>
     ```
   - Font: Monumental high-contrast serif (`clamp(40px, 6.5vw, 92px)`), centered, letter spacing `-0.03em`.

3. **Museum-Grade Information Architecture (3-Column Layout)**:
   - **Column 1 — The Philosophy**: Explanation of intimate gathering culture (4-12 people per session, meaningful dialogue, no alcohol, no commercial promotions).
   - **Column 2 — Safety & Transparency**: Clear explanation of day-of address reveals, host screening, and verifiable QR tickets. Link to `PHOTO_CREDITS.md` with full Wikimedia / Pexels attribution.
   - **Column 3 — Local Prototype Controls**: Direct controls for demo testers:
     - Reset demo data button (`localStorage.clear()`).
     - Demo clock slider indicator (`"Current time: Nov 5, 2026"`).
     - Switch between Mira (Host) and Guest profile.

4. **The Bottom Horizon Line (Crowd Silhouette)**:
   - An illustrated vector or photographic cut-out panoramic strip anchored to the very bottom of the footer (`bottom: 0`).
   - Depicts stylized silhouettes of people sitting on benches, drinking chai, playing carrom, talking in pairs, and greeting each other.
   - Rendered in rich charcoal ink (`#1A1A1A`) or warm duotone against the pure white background, giving an unmistakable identity to the website footer.

---

## 5. Rest of the Website: The Tactile Playground

### 5.1 Inspiration & Layout Structure
Inspired by Pinterest Pin `675188169180449251` (Flowery Creative Coding Playground):
- Crisp white canvas with a delicate dot-matrix background pattern.
- Retro floating OS-style window cards with `-` and `×` window action controls.
- Organic hand-drawn "wobbly pebble" badges with playful typography.
- Scattered floral blooms (`✳`) and tactile micro-interactions.

### 5.2 Key System Components

#### 5.2.1 The Retro Window Card ("The Mehfil Note")
Used across the site for special callouts: Host Welcome Notes, House Guidelines, Entry Passes, Address Revealer, and Scanner Viewfinder.

```
+--------------------------------------------------------+
|                                                  —  ×  |
|                                                        |
|   "Gatherings should feel like finding a warm room     |
|    full of friends you haven't met yet. Leave your     |
|    ego at the door, grab a chai, and roll the dice."   |
|                                                        |
|                         — Mira, Host in Kothrud, Pune  |
+--------------------------------------------------------+
```

- **Visual Specifications**:
  - Background: `#FFFFFF` (Pure White).
  - Border: `1.5px solid #111111` (Clean ink outline).
  - Border Radius: `16px`.
  - Drop Shadow: `5px 5px 0px rgba(17, 17, 17, 0.08)` (Tactile neo-brutalist offset shadow).
  - Window Header: Top right holds two distinct retro buttons:
    - Minimize `-` (toggles collapsible content).
    - Close `×` (dismisses note or returns to feed).
  - Body Content: Italicized editorial serif font (`'Instrument Serif', Georgia`), centered, with generous padding (`32px 24px`).

#### 5.2.2 Organic Wobbly Pebble Badges
Used for status indicators, category tags, and gathering attributes.

- **Shapes & Aesthetics**: Non-geometric, hand-curved organic contours instead of generic rectangular pills.
- **CSS Formula**:
  ```css
  .pebble-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 14px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    border-radius: 255px 15px 225px 15px / 15px 225px 15px 255px; /* Organic hand-drawn contour */
    transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .pebble-badge:hover {
    transform: rotate(-1.5deg) scale(1.05);
  }
  ```
- **Palette Variants**:
  - **Sage Pebble** (`bg: #EAF2EB; text: #2E4732; border: 1px solid #D2E4D4`): `"Verified Host"`, `"Host Approved"`.
  - **Terracotta Pebble** (`bg: #FAEEE9; text: #C85A32; border: 1px solid #F3D7CD`): `"Only 2 spots left"`, `"Request Pending"`.
  - **Marigold Pebble** (`bg: #FEF8EC; text: #B57512; border: 1px solid #FBE8C4`): `"Instant Join"`, `"Free Entry"`.
  - **Indigo Pebble** (`bg: #EEF3F9; text: #23395B; border: 1px solid #D5E2F0`): `"Board games"`, `"Vinyl Listening"`.

#### 5.2.3 Whimsical Floral & Starlight Accents
- The brand symbol `✳` is styled in different sizes as an ornamental blossom.
- Scattered micro-blooms (geometric 6-petal and 8-petal vector flowers in terracotta, marigold, and cornflower blue) appear sparingly near headings and section dividers, echoing the flower mosaic from the reference image.

---

## 6. Detailed View-by-View Specifications

### 6.1 Discover View (`#discover`)
The heart of Mehfil, where visitors explore gatherings by city and interest:

1. **Top Bar & Navigation**:
   - Header with bold wordmark `mehfil✳`.
   - Dynamic City Selector with auto-locate button and quick radius switch (`Near you`, `Pune`, `All Indian Cities`).
   - Primary view switcher: `Discover`, `My Gatherings`, `Profile`.
2. **Hero Scatter Section**:
   - The full floating photo gallery detailed in Section 3.
3. **Filter Ribbon**:
   - Wobbly pebble category tabs (`All Gatherings`, `Board Games`, `Music`, `Outdoors`, `Study & Coding`, `Sports`, `Chess`).
   - Clean inline search query input with keyboard shortcut `/`.
   - Neighbourhood selector dropdown (`Kothrud`, `Koregaon Park`, `Indiranagar`, etc.).
4. **Gathering Grid (Cards System)**:
   - Layout: Asymmetric 3-column / 2-column masonry grid on desktop, single column on mobile.
   - Card Architecture:
     - Top: Photographic frame with 4:3 or 16:9 crop and subtle border radius (`12px`).
     - Badge overlay: Organic pebble badge (`"₹150"` or `"Free"`, `"Instant Join"`).
     - Middle: Date & Time in tracked caps (`"SAT, NOV 8 · 5:00 PM"`), Neighbourhood (`"Kothrud, Pune"`).
     - Title: Bold serif title (`"Carrom & Chai by Sunset"`).
     - Bottom: Host thumbnail avatar, spots remaining bar (`"4 / 6 spots filled"`), and a tactile `"Join →"` button.

### 6.2 Gathering Detail View (`#event/<id>`)
1. **Hero Media Frame**: Large cinematic photography header with rounded corners and an optional photo gallery carousel.
2. **Key Metrics Bar**:
   - 4 organic summary cards: Date/Time, Location/Neighbourhood, Group Size Limit, Cost/Entry Fee.
3. **Host Card & Reputation**:
   - Host portrait, bio, verification status, and dual-blind trust score (`"Mira has hosted 12 gatherings · 100% positive reviews"`).
4. **The Gathering Story**:
   - Rich editorial description: what to expect, who it's for, what to bring.
5. **House Guidelines (Retro Window Card)**:
   - Styled as an OS window with `-` and `×` controls:
     - 100% Alcohol-free gathering.
     - Respect privacy: no unsolicited commercial pitching.
     - Address revealed on gathering morning to confirmed guests.
6. **Eligibility & RSVP Action**:
   - Instant Join or Request to Join button.
   - If conditions apply (e.g. age verification, neighbourhood residency), clean inline input cards prompt the guest.

### 6.3 The Private Gathering Room (`#room/<id>`)
Accessible only to approved guests and the host:

1. **Secret Address Vault (Retro Window)**:
   - If before event day: A playful animated countdown lock:
     *"The exact living room address in Kothrud will unlock here at 8:00 AM on gathering day."*
   - On event day: Full address revealed with a one-click copy button, landmark directions, and parking notes.
2. **Live Group Dialogue**:
   - Intimate message stream between host and guests.
   - Message bubbles in clean white cards with micro-timestamps and host crown badge.
3. **Pass Quick-Access Button**:
   - Floating action button: `"Open Your Entry Pass 🎟️"`.

### 6.4 Digital Entry Pass (`#pass/<id>`)
1. **Physical Ticket Aesthetic**:
   - Shaped like an editorial admission ticket with dashed tear-off perforation line (`border-top: 2px dashed #E2E2E2`).
   - Top section: Gathering Title, Date, Time, Venue landmark, Guest Name.
   - Center: High-contrast scannable QR Code generated via `qrcode` with crisp error correction.
   - Unique 6-character entrance code (`#K7-902`) for manual door check-in.
   - Live Status Badge: `"VALID ENTRY"`, `"ALREADY CHECKED IN"`, or `"REVOKED"`.

### 6.5 Host Door Scanner (`#scanner/<id>`)
1. **Retro OS Window Viewfinder**:
   - Live camera stream rendered inside the rounded retro window card with corner targeting brackets.
   - Real-time decoding using `jsQR`.
2. **Instant Feedback System**:
   - Audio beep simulation + visual green checkmark flash when a pass is validated.
   - Rejection alert if pass is re-scanned or unauthorized.
3. **Manual Fallback Input**:
   - Clean 6-character code entry input for quick keyboard verification.

### 6.6 Dual-Blind Feedback System (`#reviews/<id>`)
1. **Simultaneous Unlock Philosophy**:
   - Neither host nor guest can see the other's rating until both have submitted.
2. **Review Form**:
   - 3 qualitative prompt tags: `"Warm & Welcoming"`, `"Great Conversations"`, `"Respectful & Prompt"`.
   - Written note: *"What made this gathering special?"*
3. **Unlocked Review Card**:
   - Presented in an elegant italic serif quote card once both reviews are in.

### 6.7 Host Studio & Gathering Creator (`#dashboard` & `#create`)
1. **Host Studio Dashboard**:
   - Active gatherings list, pending guest requests with one-click Approve/Decline actions.
   - Attendee counter with capacity progress rings.
2. **Gathering Creation Wizard**:
   - Step 1: Concept & Title (Serif input, category selector).
   - Step 2: Date, Time & Capacity (4 to 12 participants).
   - Step 3: Location (City, Neighbourhood, Secret Address, Landmark).
   - Step 4: Photo Selection (Preset cultural photos or custom upload via `PhotoUpload.tsx`).
   - Step 5: Join Mode (Open RSVP vs. Host Review Required).

---

## 7. Animation, Motion & Micro-Interactions

| Interaction | Trigger | Animation Physics | Visual Feedback |
| :--- | :--- | :--- | :--- |
| **Hero Card Float** | Continuous | `ease-in-out`, 6s–9s loop | Gentle vertical drift (`0px` to `-12px`), out of sync |
| **Hero Parallax** | Mouse move | `cubic-bezier(0.16, 1, 0.3, 1)` | Foreground cards shift 12px, background 4px |
| **Pebble Hover** | Cursor hover | `cubic-bezier(0.34, 1.56, 0.64, 1)`, 0.2s | Slight tilt (`-1.5deg`), scale `1.05`, border darken |
| **Retro Window Close** | Click `×` button | `ease-in`, 0.25s | Scale down `0.95` and fade out |
| **QR Code Reveal** | Room enter | Spring ease, 0.4s | Unfurls from perforated ticket edge |
| **Scanner Target Pulse** | Camera active | Pulse ease, 1.8s loop | Green targeting brackets breathe gently |
| **Button Click** | Active press | `ease-out`, 0.1s | `transform: translateY(2px)`, tactile press feeling |

---

## 8. Implementation Blueprint & Codebase Mapping

When ready to apply this design system to the codebase, the following files will be refactored:

1. **`app/globals.css`**:
   - Update `:root` variables: set `--canvas-bg: #FFFFFF;`, define new dot-matrix background, import Google Fonts (`Instrument Serif` or `Playfair Display`).
   - Add `.canvas-grid`, `.hero-scatter-container`, `.hero-card-floating`, `.pebble-badge`, `.retro-window`, `.footer-horizon`.
2. **`app/page.tsx`**:
   - **Hero Replacement**: Replace existing `.feature-hero` with the new scattered floating gallery layout using `punePhotos` and curated event images.
   - **Footer Replacement**: Replace default `<footer>` with the architectural monument statement, 3-column information grid, and bottom horizon line.
   - **Components Styling**: Wrap guidelines, passes, and alerts into the `.retro-window` format.
   - **Pill Badges**: Update category navigation and event badges with `.pebble-badge` styling.
3. **`app/CityPicker.tsx`**:
   - Polish input field with crisp hairline borders, tactile hover states, and clear typography.
4. **`app/DemoAccount.tsx`**:
   - House demo toggles in a discreet floating retro widget in the bottom-left corner.

---

## 9. Conclusion & Design Sign-off

This design system elevates Mehfil from a plain prototype to a distinguished, culturally rich, and visually captivating digital gathering space. By synthesizing the **high-fashion editorial scatter gallery**, the **architectural monument and horizon crowd silhouette**, and the **tactile, whimsical digital playground**—all over a pristine, high-contrast **white canvas**—Mehfil achieves a timeless aesthetic that celebrates warmth, community, and human connection across India.

