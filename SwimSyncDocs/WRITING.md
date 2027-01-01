# Writing a SwimChapter guide

Readers are swim school admins, coaches and parents in Singapore. Many are busy and not technical. Some have ADHD.

## Where facts come from

1. Read the screen's code first: its page, `ui/` and `domain/` files. That is what the reader sees.
2. Use `PRD.md` for rules the code doesn't make obvious. Search it, don't read it all. If it disagrees with the code, the code wins.
3. Can't confirm something? Leave it out.

Never write about: the Platform page, or anything that `BACKLOG.md` says is unbuilt. Never include a real person's name, a price list, or how the system is protected inside.

## How to write

- One guide answers one question. The title is the task: "Cancel a lesson".
- Start with the steps. Reasons and rules come after.
- Short sentences, plain words, British spelling. Say "you". No jargon: not "tenant", "session", "sync", "RPC", "enrolment".
- One action per step. Five steps or so. Split a longer job into two headings.
- Money is `S$30.00`. Dates are `5 Dec 2026`.
- No filler, no "simply", no "please note", no marketing. Don't use em dashes.
- Warn before anything that can't be undone or that changes money.
- 100 to 300 words is normal. Shorter is better.

## Bold means "on the screen"

Bold only the exact words shown on a screen: button, menu, tab, field or status names. Copy them letter for letter.
Write a menu path as `**Billing → Monthly invoices**`. Never use bold to stress a word.
If a button's words change with the data ("Set price from 7 Nov"), describe it without bold.

`npm run check` refuses a bold name that no screen shows, and a link to a guide that doesn't exist.

## Shape

```mdx
---
title: Cancel a lesson
description: One short sentence. It shows under the title in search results.
sidebar:
  order: 3
---
import { Steps, Aside } from "@astrojs/starlight/components";

One sentence: when to do this.

<Steps>

1. Open **Schedule → Calendar**.

2. Press the lesson.

</Steps>

## What happens next

<Aside type="caution" title="Before you do this">
Only for a real risk.
</Aside>
```

`Aside` types: `note`, `tip`, `caution`, `danger`. At most two in a guide. Import only what you use.
Link to other guides like `[mark lessons](/admin/lessons/mark-lessons/)`.
If a guide needs a certain role, say so in one line near the end: "You need Edit on Billing & payments."

## Pictures

The pictures show a made-up school, "Demo Swim School". Never use a picture of a real school.

1. Start SwimChapter on this Mac, as in `LOCAL_DEV_GUIDE.md`: the app, the admin panel and the billing function. If a step fails, use no picture from that run. Make sure no other session is using the database.
   The first time, also run `npm install` in `.claude/skills/run-ui-playwright/drivers`.
2. Run `npm run pictures` here. It adds the made-up school, takes every picture again and removes the school.
3. Look at every new picture before you commit it. Every PayNow QR must be covered by the word "Sample".

If the apps use other ports, set `ADMIN_URL` and `EXPO_URL` first.

Add a picture to a guide like this, after the last step:

```mdx
import Screen from "../../../../components/Screen.astro";

<Screen name="book-trial" alt="The Book a trial form" />
```

To add a new picture, add a step to `pictures/take.mjs`.

## The three sections

Parents, coaches and admins each have a start page, a menu and a search that show only their own guides.
Put new admin tasks inside a group listed in `src/sections.mjs`. The admin What's new page has its own sidebar link. Parent and coach menus include their whole folders.

## What's new

Use [update-guides](../.claude/skills/update-guides/SKILL.md) to review releases. Keep customer copy in `src/news.mjs`, newest first. Link each entry to a current guide for its audience. Keep exact screen labels and button instructions in the linked guide where the checker can verify them. Use the release date in Singapore. Check that each role sees only its own entries in the built site and search results.

After updating Starlight, search for "pay" in the coach guides. Only coach guides should come up.

## Before switching on reviewed billing

The [activation plan](../docs/plans/BILLING_SIMPLIFICATION_PLAN.md) requires a holiday guide update before switching. The guide at `7162819f` covered both modes during rehearsal. Recheck its **Choose classes** and recovery steps against the actual release, including permissions, used credits, extra lessons and late joiners. Check family costs and notice rules too. Run a full guide audit for a switch change even when the release tag stays the same.

## The guides

- `/parent/`: get-started, add-a-child, lessons, cant-make-it, pay, packages, invite-a-friend, your-account
- `/coach/`: get-started, mark-attendance, your-week, your-pay, write-an-update
- `/admin/set-up/`: first-steps, business-profile, admins-and-roles, add-a-coach, coach-leaves, shadow-coach, classes, price-or-coach-change, class-types, locations, levels
- `/admin/children/`: families-join, add-a-child, parent-requests, put-in-a-class, change-class, child-or-family-leaves, assess-children, child-record, progress-updates
- `/admin/lessons/`: calendar, mark-lessons, cancel-a-lesson, holidays, trials, make-ups, substitutes, change-history, attendance, extra-lesson
- `/admin/money/`: monthly-invoices, collect-payments, paynow, credit-notes, sell-packages, package-changes, referrals, coach-pay, accounting, missed-lessons
