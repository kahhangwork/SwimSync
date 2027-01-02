# SwimChapter brand assets

The mark is **B2 "Current"**: a blue wave that folds into an open book. The owner approved it on 30 December 2026.
The design rules are in `DESIGN.md` → Logo. The approved pack, its guidelines and the script that draws every file are in
[`docs/plans/assets/swimchapter-b2/`](../docs/plans/assets/swimchapter-b2/README.md).

The SVGs here are copies from that pack. To change the mark, edit the pack, run
`node docs/plans/assets/swimchapter-b2/render.mjs` and copy the results again.

| Where | File from the pack |
|---|---|
| `SwimChapterApp/assets/` icon, adaptive-icon, splash, logo-mark, logo-mark-small | `icons/`, same names |
| `SwimChapterApp/assets/favicon.png` | `icons/favicon-48.png` |
| `SwimChapterApp/public/favicon.ico`, `SwimChapterAdmin/public/favicon.ico` | `icons/favicon.ico` |
| `SwimChapterAdmin/public/icon.png` | `icons/favicon-32.png` |
| `SwimChapterAdmin/public/apple-touch-icon.png` | `icons/apple-touch-icon.png` |
| `SwimChapterDocs/public/favicon.svg` | `svg/favicon.svg` |
| `SwimChapterDocs/src/assets/logo.svg` | `svg/favicon.svg`, with a width and height of 64 |

There are two drawings. Use the small one from 16 to 32 px, because its wider gap keeps the two pages apart. Use the standard
one above 32 px. Both `components/Logo.tsx` files choose by size. The admin draws the paths itself, so a changed mark must be
copied there too. The app uses pictures, because it has no SVG package.

## Where the mark is deliberately *absent*

The **invoice email** (`supabase/functions/generate-invoices/email.ts`) is headed
with the **tenant's** logo and business name, not SwimChapter's — a parent pays their
coach or school, and an invoice headed "SwimChapter" reads as a platform bill. The
platform is named in the footer only. That is a deliberate product decision; do
not "fix" it by putting this mark in the header.

The **password-recovery email** (`supabase/templates/recovery.html`) uses a plain
text wordmark in its header. That is intentional too: SVG does not render in
most email clients, and a hosted PNG adds a broken-image and blocked-image failure
mode to a message the user needs in order to get back into their account.
