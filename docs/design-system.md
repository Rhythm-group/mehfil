# Mehfil design system

Photos bring the colour, Mehfil brings the punch. Hosts upload whatever is on their phone, so the interface stays neutral and gets its character from type, one orange and the date block.

Live on the landing page. The app screens still use the older `.live-shell` styles in `app/globals.css` and move over one flow at a time.

## Rules

1. **One orange action per view.** Other buttons are quiet. Orange also marks "1 or 2 places left" and covers without a photo.
2. **Text on orange is dark.** White on `#ff5c22` is about 3:1 and fails. For orange text on a page, use `--text-accent`.
3. **No text on photos.** Title, price and places left sit below. The date block has its own solid background.
4. **No filters on photos.** Faces, skin and food should look real.
5. **Works from 360px.** No sideways scroll, and tap targets of at least 44px.
6. **Say when content is an example.** Never show made-up gatherings as real.

## Where things are

| Piece | File |
|---|---|
| Colour, radius and spacing tokens; buttons; cards | `app/design.css`, scoped to `.mf` |
| Typeface: Archivo, with its width axis | `components/ui/fonts.ts` |
| Wordmark | `components/ui/Wordmark.tsx` |
| Cover and date block | `components/ui/Cover.tsx` |
| Gathering card | `components/ui/GatheringCard.tsx` |

Wrap a screen in `<div className={`mf ${archivo.variable}`} data-theme="light">`. Components use the role tokens (`--surface-base`, `--action`), never the `--p-*` primitives.

## Type

Headlines are Archivo at weight 850 and 80% width, with tight tracking and 0.95 line height. Everything else is Archivo at normal width, 16px or larger for body text and never below 13px.

## Covers

`Cover` is the only way to show a gathering's photo.

| Upload | What people see |
|---|---|
| Wide photo | Cropped to 4:3 |
| Tall photo or poster | Shown whole, on a blurred copy of itself |
| Missing or broken | An orange cover with the category name |

## Themes

The landing page is always light. App screens will follow the person's choice, or their device, through `data-theme`.
