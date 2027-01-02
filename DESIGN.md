---
name: SwimSync
description: Visual design system for the SwimSync parent app, coach app and admin panel
colors:
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  ink: "#0a0a0a"
  ink-secondary: "#525252"
  ink-muted: "#6b6b6b"
  ground: "#fafafa"
  surface: "#ffffff"
  border: "#e5e5e5"
  border-strong: "#d4d4d4"
  divider: "#f0f0f0"
  selected: "#ededed"
  menu: "#0c2340"
  menu-ink: "#c9d6ea"
  menu-muted: "#9db2d0"
  status-neutral-text: "#525252"
  status-neutral-bg: "#f5f5f5"
  status-neutral-border: "#e5e5e5"
  status-info-text: "#1e40af"
  status-info-bg: "#eff6ff"
  status-info-border: "#bfdbfe"
  status-warning-text: "#92400e"
  status-warning-bg: "#fffbeb"
  status-warning-border: "#fde68a"
  status-danger-text: "#b91c1c"
  status-danger-bg: "#fef2f2"
  status-danger-border: "#fecaca"
  status-success-text: "#166534"
  status-success-bg: "#f0fdf4"
  status-success-border: "#bbf7d0"
typography:
  display:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-secondary:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
  money:
    fontFamily: "Geist, system-ui, sans-serif"
    fontFeature: "\"tnum\" 1"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 16px"
  button-disabled:
    backgroundColor: "{colors.status-neutral-bg}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.md}"
  status-tag:
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 12px"
---

# Design System: SwimSync

> **This is the VISUAL design system** — colours, type, spacing, components and the logo: what a screen
> should look like. It is **not** code architecture; that is `docs/ARCHITECTURE.md` and the feature write-ups in
> `docs/design/`. The name `DESIGN.md` is a standard (Google's DESIGN.md format) that design tools such as
> Impeccable load automatically, which is why it is not called anything else.
>
> **Status (2026-10-14): ADOPTED.** Every screen in the parent app, coach app, admin panel, platform panel, public
> token pages, auth screens and every transactional email follows this file (UI restyle Phases 0–7,
> `docs/plans/UI_RESTYLE_PLAN.md`). The legacy sky palette is gone, and each app's `lib/designTokens.drift.test.ts`
> fails on any Tailwind default-palette colour class outside its allowlist (`SwimChapterAdmin/lib/classColours.ts`,
> tenant data). The gaps it left were closed on 2026-11-18 (`docs/BACKLOG_SHIPPED.md`, *UI restyle leftovers*). Code that disagrees with this file is now a defect.
> Chosen from three drawn directions; mock-ups:
> https://claude.ai/artifact/2gSDdtZbKEb3pVnmDiVEKK · logo concepts: https://claude.ai/artifact/PxWBq9tXtsBYZEgnnvRYKT

## Tokens as Tailwind classes

Both `tailwind.config.*` files carry the front matter above as **added** classes (the legacy `primary-50…900` sky
shades stay until no screen uses them). Each app's `lib/designTokens.drift.test.ts` fails if a config and this file
disagree — change both together.

| Token | Class |
|---|---|
| primary / primary-hover | `bg-primary`, `hover:bg-primary-hover` (`text-primary`, `ring-primary`…) |
| ink / ink-secondary / ink-muted | `text-ink`, `text-ink-secondary`, `text-ink-muted` |
| ground · surface · divider · selected | `bg-ground`, `bg-surface`, `divide-divider` / `border-divider`, `bg-selected` |
| menu / menu-ink / menu-muted | `bg-menu`, `text-menu-ink`, `text-menu-muted` (admin menu only) |
| border / border-strong | `border-border`, `border-border-strong` |
| status-{tone}-{text,bg,border} | `text-status-warning-text`, `bg-status-warning-bg`, `border-status-warning-border` |
| rounded sm / md / lg | `rounded-tag` (4) · `rounded-control` (6) · `rounded-card` (8) — Tailwind owns `rounded-sm` |
| display · headline · body · body-secondary · label | `text-display`, `text-headline`, `text-body`, `text-body-secondary`, `text-label` |
| the floating shadow | `shadow-float` |
| Geist | the default (`sans`) in both apps — admin via `next/font`, app via `components/GeistFonts.tsx`; `font-geist` names it explicitly |

## Overview

**Creative North Star: "The Pool Deck Clipboard"**

SwimSync is the clipboard a coach carries along the pool deck and the statement a parent checks at the end of
the month: plain, legible, trusted with money. The look borrows the restraint of the Cloudflare dashboard and
Tailwind's Catalyst kit — neutral greys, thin borders, one blue — because every screen is an **Operate** surface:
somebody is marking a lesson, paying an invoice or closing a billing month, and the design's job is to get out
of the way and make the next action and the state of things unmistakable.

Character lives in precision, not decoration: aligned money, honest status words, a blocked month that looks
blocked. The same system serves three very different readers — a coach with wet hands and one thumb, a parent
who opens the app once a month, and an admin working a 30-row table — so density changes per surface, but
colours, type, status meanings and shapes never do.

**Key characteristics:**
- Flat surfaces separated by 1px borders; no card shadows.
- One accent colour, used only for the single primary action and links.
- A five-step status scale shared by all three apps, always paired with a word.
- Geist throughout; money in tabular figures.
- 44px touch targets on mobile; denser 36px controls on the admin desktop.

## Colors

A near-monochrome system with one confident blue and a fixed status scale.

### Primary
- **Lane Blue** (`#2563eb`): the one primary button per screen or section, links, focus rings and the active
  navigation indicator. White text on it passes 4.5:1 (≈5.2:1). Hover `#1d4ed8`.

### Neutral
- **Ink** (`#0a0a0a`): headings, body text, the active tab label, amounts.
- **Ink Secondary** (`#525252`): supporting lines, inactive tab and nav labels, table cell text that is not the key.
- **Ink Muted** (`#6b6b6b`): table headers, captions, timestamps. Never below 12px.
- **Ground** (`#fafafa`): the screen background behind cards.
- **Surface** (`#ffffff`): cards, tables, inputs, the tab bar.
- **Border** (`#e5e5e5`) and **Border Strong** (`#d4d4d4`): card and container outlines; outlined buttons and inputs.
- **Divider** (`#f0f0f0`): lines inside a card or between table rows.
- **Selected** (`#ededed`): the fill behind a selected segment.
- **Menu** (`#0c2340`), **Menu Ink** (`#c9d6ea`) and **Menu Muted** (`#9db2d0`): the admin menu, its links and its small print. Nowhere else.

### Status scale — one meaning per colour, in all three apps

Each status is a text / background / border trio, and it always appears as a **word** in a tag — colour is never
the only signal.

| Status | Means | Text · Bg · Border | Examples |
|---|---|---|---|
| **Neutral** | Nothing to do yet | `#525252` · `#f5f5f5` · `#e5e5e5` | Upcoming · Not run yet · No students · Open (month not generated yet, nothing blocking) |
| **Info** | Waiting on someone else | `#1e40af` · `#eff6ff` · `#bfdbfe` | Claimed (parent says paid, admin to confirm) · Pending package · Awaiting confirmation |
| **Warning** | Needs doing soon | `#92400e` · `#fffbeb` · `#fde68a` | Due · Not marked (today's lesson) · 3 of 5 marked |
| **Danger** | Stuck or overdue — someone must act to unblock | `#b91c1c` · `#fef2f2` · `#fecaca` | Overdue · Not marked (a past lesson) · Last run failed |
| **Success** | Done | `#166534` · `#f0fdf4` · `#bbf7d0` | Paid · Marked · Closed |

### Named Rules
**The One Blue Rule.** `#2563eb` is the only blue. Links use it too; there is no second link blue. Info tags use
their own darker `#1e40af` text on a tint, never the accent as a fill.

**The Red Means Stuck Rule.** Red is reserved for something that is blocked or overdue and needs a person to
unblock it. An invoice that is merely unpaid and within its month is **Due** (amber), not red. A billing month is
red only while something blocks it; an open month that just has not been generated is neutral.

**The Claimed Is Its Own State Rule.** "Parent says paid" is never a grey footnote under a red badge. It is an
**Info** tag, it is the admin's most actionable state, and its row action is *Confirm payment*.

## Typography

**Font:** Geist (fallback `system-ui, sans-serif`) for everything. No second family, no mono in the UI.

**Character:** crisp and technical, softened by generous line height and plain-English labels.

### Hierarchy
- **Display** (600, 24px, line-height 1.2, −0.02em): the screen title on mobile ("Billing", "Coach Daniel"). Admin
  page titles 26px.
- **Headline** (600, 16px, 1.3): card titles — "September 2026", a class name.
- **Body** (400, 14px, 1.5): rows, amounts, button labels (buttons use 600).
- **Body Secondary** (400, 13px, 1.45, `#525252`): the line under a title — "Ethan · 8 lessons · due 15 Oct".
- **Label** (500, 12px): status tags, tab-bar labels, table headers. **12px is the floor for any text.**

### Named Rules
**The No Subtitle Rule** (user, 2026-12-17, admin panel). A line in a page's title bar, or under a heading, carries a live fact — a count, an amount, a
date, a name — or it is not there. Never a sentence explaining the page. Kept exceptions: a warning or a link that exists nowhere
else (History's "not a complete legal audit", the holiday CSV source, "a leaked code cannot be rotated").

**The Information Tooltip Rule** (Admin, Parent and Coach). If the text explains how something works, put it behind ⓘ.
If a person needs it before acting, keep it visible. Split mixed passages. Remove repeated headings.
Keep amounts, dates, payment and access consequences, warnings, manual steps, errors, empty states and unique links visible.
Place one `InfoTip` beside the nearest relevant heading, field label or action, outside the interactive element.
Give it a distinct accessible name and concise text. Keep shared table details on `CellInfo`.
Use click, tap or keyboard. Never rely on hover. Dismiss with an outside press, Escape or native Back without losing edits.
When migrating another passage, add its optional wording to `tools/eslint/info-tip-copy.txt` and check both open and closed states.

**The Aligned Money Rule.** Every amount uses tabular figures (`font-variant-numeric: tabular-nums`), is
right-aligned in tables and rows, and is written `S$1,260.00`; a reduction is `−S$30.00` with a true minus.

**The Plain Words Rule.** Label money the way a parent would say it: "8 lessons", "Credit", "To pay" — never
"Gross" or "Net" on a parent screen. The admin table may keep Gross / Net column headers.

**The One Date Style Rule.** Dates read `15 Oct`, `Thu 8 Oct`, `Sept 2026`, `22 Sept 2026` — never `8/10/2026`.
September is always **"Sept"** — the database (`sg_date_label`), the emails and en-SG `Intl` all say it, and CI
guard G-Sept (`scripts/check-sept.sh`, §7.302) refuses "Sep".
Display goes through `formatSgStamp()` (CLAUDE.md, §7.229).

## Layout

- **Mobile (parent, coach):** 390px reference width, 20px side gutter, sections stacked with 20px gaps, 8px
  inside a section. The primary action sits in the lower half of the screen where a thumb reaches it.
- **Admin desktop:** a 232–260px navy menu, content on Surface with 32px × 40px padding.
  Below 800px the menu becomes a bar with a Menu button. Wide tables scroll inside their own bordered box.
- **Spacing scale:** 4 · 8 · 12 · 16 · 20 · 24 · 32px. Nothing off-scale.
- **Density:** mobile controls are 44px tall; admin controls 36px (row buttons 30px).

## Elevation & Depth

Flat by default. Cards, tables and the tab bar are separated by 1px borders on a Ground background, never by
shadows. The only shadow is for things that float above the page — modals, dropdown menus, toasts:
`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08)`.

**The Flat-By-Default Rule.** If it does not float, it does not cast a shadow.

## Shapes

Small, consistent corners: tags 4px, buttons and inputs 6px, cards and containers 8px. No pills, no fully-rounded
buttons, no corner radius above 8px except the app icon tile. Status dots are 8px circles and always sit beside
a word. A person's initials sit in a round disc beside their name (`Person`, user, 2026-12-22).

## Components

### Buttons
- **Primary:** Lane Blue fill, white 600 text, 6px corners, 44px mobile / 36px admin. **One per screen or section**
  — it names the thing the screen exists for ("Pay S$210.00 via PayNow", "Mark attendance", "Generate invoices").
- **Secondary:** white with a `#d4d4d4` border and Ink text, same size. Everything that is not the main action.
- **Text link:** Lane Blue. A standalone link ("Already paid? Let Splash know", "View details") has no underline
  at rest and underlines on hover; a link **inside a sentence is always underlined**, so colour is not its only
  signal. At least 44px tall on mobile.
- **Destructive** (Write off, Void, Cancel package): secondary style with Danger text `#b91c1c`, always behind a
  confirmation step (in the mobile app `confirmAction`, `SwimChapterApp/lib/confirm.ts` — never `Alert.alert`, which
  does nothing on RN-web).
- **Disabled:** `#f5f5f5` fill, `#6b6b6b` text, and **the reason shown next to it** (see the Blocked-Action Rule).
- **Focus:** 2px Lane Blue ring, 2px offset, on every interactive element.

### Status tags
12px / 500, 4px corners, 1px border, `2px 6px` padding, colours from the status scale. One tag per row or card,
top-right on cards, its own column in tables.

### Cards
White Surface, 1px Border, 8px corners, 16px padding, no shadow. Internal sections split by a Divider line.

### Inputs
White, 1px Border Strong, 6px corners, 44px mobile / 36px admin, visible label above (never placeholder-only).
Focus: Lane Blue border plus the focus ring. Errors: Danger text directly under the field. Picking a month or a
date is a picker, never a free-text field.

### Tables (admin)
Header row on Ground with 12px Ink Muted labels; rows separated by Divider; key column (parent name) in 500
weight; money right-aligned and tabular. **At most one inline action per row** — the one the row's state calls
for (Due → *Mark paid*, Claimed → *Confirm payment*); everything else in a row "…" menu, and repeated actions
across rows go in a bulk-selection bar.

**One text size, one row height** (user, 2026-12-19). `components/tableCells.drift.test.ts` refuses the rest.
- Every cell is Body, 14px Geist: the key column 500 in Ink, everything else 400 in Ink Secondary. 12px is for column headers, a `Tag` and
  the label of a small button. Reference numbers and codes are Geist too.
- Every row is 55px. Nothing sits on a second line under a cell's value. A short fact that matters gets its own column; a fact about one
  row goes behind the info button (`CellInfo`); a list shows its first item and "+N more" (`FirstOfMany`); long text is cut with "…" and
  opens in full (`ClippedText`).
- Three things may make a row taller: the children on an invoice or a package, one line each (`NameStack`), each child's payment tag on Overview, and an error under the button
  that failed. The role grid is a form: every row has a hint under its name, so its rows are equal.
- Own columns only where the table still fits a 1280px laptop. Spare width is shared between the columns, as in the approved mock-up
  (2026-12-23), so a wide screen never leaves one empty stretch at the right. A column is never narrower than its text.

The Students table can scroll horizontally with Student and Actions pinned. The column picker floats above the table. On desktop the admin sidebar can collapse to icons. A student name opens the same tabbed drawer as Actions. International contact fields use a searchable country dropdown on admin and a bottom sheet in the mobile app, with the calling code on the left.

### Colour in the lists (admin, 2026-12-23)
Four components in `components/ui/` carry it. Colour never says anything the words beside it don't.
- **`Person`:** initials in a disc, for the row's key person only. Coach columns stay plain text.
- **`ClassName`:** the class's colour dot, then its title. Hover names the colour.
- **`Meter`:** a short bar beside a number (places taken, lessons left). No known limit, no bar. It shows at every
  width.
- **`EmptyState`:** a drawing, one sentence and the first thing to do, in place of the table. Only when nothing exists yet: a search or
  filter with no matches keeps the table and says so there. The page's own button moves into the drawing, so there is never a second one.

### Calendar (admin, 2026-12-23)
A lesson's text is never cut off. Each view shows only what fits, and hovering a lesson gives the rest (coach, place, children).
- **Week:** a column per day. Name, then time and coach. **Month:** the name only, on up to three lines, then "+N more".
- **Day:** an hour grid from the first lesson to the last. **List:** one row per lesson with the children and the places bar.
- `verify-admin-look` fails if a 31-character class name is cut at 1280px, or if the calendar's controls take a second row.

### Page controls (admin, 2026-12-23)
- **`Toolbar`:** search, filters and the count on one row, the page's own button at the right end. `SearchBox` is its search field.
- **`SearchBy`:** the search field with a "search by" list in front (Monthly invoices, Credit notes, Attendance).
- **`Segmented`:** two to five choices that replace each other, such as Day, Week, Month and List.
- **`Bar`:** a full-width money bar (Home, Accounting). On Accounting the Invoices bar is Lane Blue for paid and its 25% tint for outstanding, with both amounts
  written under it. `Meter` is the short one inside a row.
- **`Table pinned`:** keeps the first column, or the first and the last, in view when a wide table scrolls (Monthly invoices, Packages, Credit notes).
- **`PastBookings`:** the red card for make-ups and trials that still need marking.

### Title bar (admin)
Every admin page opens with `PageHeader`: one white bar, the same height as the menu's
logo block, with a 1px line under it (user, 2026-12-18). The section's tabs sit directly under it, above the page's own buttons.
- **In the bar:** the title and optional contextual ⓘ, at the same spot on every page. A lesson or a class being assessed carries its date, time and place in the
  title, a step smaller, in regular weight and Ink Secondary (`subtitle`).
- **Only contextual help may be a button in the bar.** Every other button goes on the first row below it, at the right end: beside the filters, the section heading it belongs
  to, the count, or the back link.
- A back link goes on the line **under** the bar (`back`), never above the title, with a related page at the right end (`related`).

### List count (admin)
Every table says how many rows it holds on a line just above it, with `ListCount` (user, 2026-12-18): "Total active students: **24**", and
once a search or filter narrows it, "Showing **2** of 24 active students". The total names what it counts: active by default, everyone
when the filter says All. It stays put while a search narrows the list, is absent when it is not known or failed to load (never a false 0),
and reads `1000+` when the list is cut off. On a page with a button but no filters it shares the button's row. Monthly invoices also has three money cards, Total
outstanding, Overdue and Claimed. Pressing one shows exactly the invoices behind it (`MetricCard` with `onClick`).

### Redesigned app screens (coach app, 2026-12-24; the parent app follows)
Colours come from the tokens above. These sizes apply to the redesigned screens only (`text-app-*` in `SwimChapterApp/tailwind.config.js`).
- **Type:** page title 26px, a lesson's time 20px, section heading 17px, rows and buttons 15px, the line under a name 14px. Amounts and times are tabular.
- **Cards** have 12px corners. A lesson card carries a 4px stripe in its class colour; the lesson on now has a 2px Lane Blue border.
- **Marking:** Present and Absent are 74 × 46px. Chosen, Present is `#166534` and Absent `#525252`, always with the word. A phone 360px wide or
  narrower gets narrower buttons. Everything else a child can be marked is behind "…".
- **Save** names what it saves ("Save: 3 present, 1 absent"). While grey, it names what is missing ("Mark Kai to save").
- **Sheets** rise from the bottom over the page and close with their own button, a press outside or Escape. Closing with unsaved marks asks first.
- **Icons** are Feather, through `components/ui/Icon.tsx` by meaning, never by glyph name.
- **Tabs:** Today, Week, Me. The red number on Today counts lessons from past days that are not marked.

### Navigation
- **Mobile tab bar:** white, 1px top border, 64px tall plus `env(safe-area-inset-bottom)`. Inactive labels 12px
  `#525252`; the active tab is Ink 600 **with a 2px Lane Blue indicator** — never shade alone.
- **Admin menu** (user, 2026-12-22): deep navy, headed by the school's name, with 8 sections and never a list of pages. Links are 14px Menu
  Ink; the current section has the Lane Blue fill with white 600 text. `lib/adminNav.ts` holds the pages and their sections.
- **Admin tabs:** a section's pages, under the title bar. The current tab is Ink 600 with a 2px Lane Blue line and `aria-current="page"`.
  A page or section the role can't open is absent, a section with one page shows no tabs, and neither does a
  page inside a tab (one lesson, one class's assessment), where a press would drop unsaved marks.
- **Settings** (user, 2026-12-22): every settings page has the same list down its left side, grouped, with a search box, in place of tabs. A
  working page links to its settings at the right end of its tabs.
- **Save bar:** a settings page saves through one bar at the bottom, never one button per field and never on blur. It appears once something
  changed, says what didn't save, and leaving asks Save, Discard or Stay. Lists of things (locations, levels, admins) keep their own dialogs.
  A blue line above the fields says what the settings mean in practice, with real dates and amounts (`Example`).
- **Page names:** a page's heading is its name in the menu, in sentence case. `lib/adminNav.test.ts` refuses a mismatch.
- **Count badges** use the status colour of what they count (unmarked lessons = Danger). A section shows the total of its tabs.

### Logo — concept 2a, "wave into a tick"
A single stroke: a swell of water that flows into a tick — the lesson marked, the invoice paid.
- **Geometry (64×64 viewBox):** `M6 32Q13 21 20 32T34 32L42 42 58 18`, stroke width 8.5 (9 at 32px, 10 at 16px),
  round caps and joins.
- **Colour:** Lane Blue on light grounds; white on Lane Blue for the app-icon tile; white on Ink for dark grounds.
- **Lockup:** mark left of the "SwimSync" wordmark in Geist 600, −0.03em.
- **Shipped 2026-10-11** — `brand/` sources, both `components/Logo.tsx` and every raster (`node brand/render.mjs`;
  production notes in `brand/README.md`). In a tile the mark is ~70% of the tile's width. The lockup's wordmark is
  Geist since UI restyle step 1.1. IPOS trademark search: run by the owner 2026-10-11,
  clear.

### Signature behaviours (from the 2026-10-11 critique)
**The Blocked-Action Rule.** An action the system will refuse is shown **disabled with the reason beside it and a
link to fix it** — "Generate invoices · 2 lessons unmarked → Review". Never a live-looking primary button that
fails on press. **One exception** (user, 2026-12-23): Generate on Monthly invoices is greyed out only while the month has not ended or a
run is going, so a wrong count on the page can never stop billing. The marking step beside it says what is left.

**The Pay-First Rule.** On a parent invoice, *Pay via PayNow* is the full-width primary; *Already paid?* is a text
link beneath it, never an equal button beside it. After a claim the card shows an **Info** tag — "Claimed ·
awaiting confirmation" — so the parent leaves reassured.

**The Blocker-Outranks-Routine Rule.** Anything that blocks billing (an unmarked past lesson) is the loudest thing
on the coach's screen: a Danger container above *Today*, the consequence in words ("Blocks September billing"),
and the screen's primary button. A routine lesson happening now does not outrank it.

## Do's and Don'ts

### Do:
- **Do** use exactly one Lane Blue primary per screen or section.
- **Do** pair every status colour with a word, from the five-step scale only.
- **Do** keep all text at 12px or larger and at least 4.5:1 contrast.
- **Do** right-align money in tabular figures.
- **Do** say why an action is disabled, right next to it.
- **Do** design the empty state and the long-name case ("Wei Ling Ong", "Emma, Noah") for every list.

### Don't:
- **Don't** add shadows to cards, gradients, glassmorphism, or emoji as icons.
- **Don't** introduce a second blue, a second font, or radii above 8px.
- **Don't** use red for a plain unpaid invoice — that is Due (amber). Red means stuck.
- **Don't** show two equal-weight buttons for a decision that has an order (pay, then claim).
- **Don't** use `Alert.alert` for feedback in the mobile app — it is a no-op on RN-web; use `confirmAction`, the
  Toast or inline text.
- **Don't** restyle many screens in one change — the UI drivers assert on visible text; migrate a screen at a time.
