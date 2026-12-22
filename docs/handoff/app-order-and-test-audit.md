# Backlog items from a second session, 2026-12-22

The user asked for both items below to go into `BACKLOG.md`. They wait here because the admin redesign session was editing
`BACKLOG.md` at the time. Nothing here is part of the admin redesign or its pull requests, and nothing here is approved to build.

**For `/update-docs`:** paste each block where it says, then `git rm` this file in the same commit.

## 1. Parent and coach app: Expo update, phone, redesign, stores

### Paste under *Current build order*, after *Admin redesign — before Wave 17 B2*

#### Parent and coach app — after December is billed

The user settled this order on 2026-12-22. It is an order, not a go: each step needs the user's word.

1. December is billed and the user has deleted `scripts/billing-freeze.txt`.
2. *Test audit*, if the user wants it first (see its entry).
3. *Update Expo* (**M**).
4. Run the app natively on the user's own phone, with *A native smoke test before the first store build* (**M**).
5. *App redesign* (**L**), checked on that phone as well as in the browser.
6. *Native store builds* (**M**), then *Push notifications* (**M**).

**Decide first:** whether steps 3 to 5 go before or after Wave 17 B2. Before is recommended and not yet confirmed. B2 lets parents give
absence notice, so its app screen would be built once, in the new design. The cost is that packages with no end date stay off for longer.

### Paste under *Platform and reach*, before *A native smoke test before the first store build*

### Update Expo — **M** `[2026-12-22]`
Move `SwimSyncApp` from Expo SDK 52 to a current version. SDK 58 was the newest stable release on 2026-12-22.

**Why:** the stores won't take the app as it is. React Native 0.76 targets Android level 34 and Google Play asks new apps for 36. Apple
asks for a build made with Xcode 26, and Expo recommends SDK 54 or later for that. The update can affect every screen, so doing it before the
redesign avoids checking the redesign twice.

**Notes:** `package-lock.json` matches `scripts/lib/billing-paths.txt`, so the freeze blocks this and it needs a green full browser run
afterwards. The web app at swimsync.sg gets the same update. Check that NativeWind and expo-router support the chosen version before starting.
Ask the user before adding any new package.

### App redesign — **L** `[2026-12-22]`
Give the parent and coach app the same kind of rethink as the admin panel.

**Why:** the user wants it to match the admin redesign.

**Notes:** the app is one Expo codebase for web, iPhone and Android, so one redesign covers all three. It may be smaller than the
admin one: each role has 4 tabs, and colours, fonts and buttons were redone in October (`docs/plans/UI_RESTYLE_PLAN.md`). **Decide first:** which
screens bother the user. Start with a mock-up, as for admin. Two screens already work differently on a phone build:
- PayNow shows the QR code with the amount filled in on the web only (`features/paynow/domain/usePayNow.ts`).
- A child's birthday must be typed as `YYYY-MM-DD`, with no date picker (`components/ui/DateField.tsx`). A picker may need a new package.

### Add to *Native store builds (iOS / Android)*, under **Notes**

Planned after the *App redesign*, so the store screenshots show the final design (user, 2026-12-22). The $99 a year is still not approved.
Apple also requires an app with sign-up to let people start deleting their account inside the app
(https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/). Parents can register in ours and a search found no
delete option. **Decide first:** what happens to invoices and attendance when a parent deletes their account.

### Change in *Parked work*

Remove the line "Native smoke test → native store builds → push notifications." It now has a place in the build order.

## 2. Test audit

### Paste under *Foundations and engineering debt*, as the first item

### Audit every test for stale ones — **L** `[2026-12-22]`
Go through every suite and sort each test into keep, fix, merge or delete.

**Why:** a stale test costs time on every run and can hide a gap by passing for the wrong reason. The Expo update and the app redesign will
both lean on these tests.

**Scope on 2026-12-22, in files:** 132 database (pgTAP), 6 HTTP, 36 Deno, 357 admin, 145 app, 80 browser drivers. Count again before starting.

A test is stale if it:
1. covers a screen, function or rule that no longer exists
2. can't fail: break the code it covers and it still passes
3. repeats what a faster test already proves
4. holds an old decision that `PRD.md` has since changed
5. depends on seed data or a date that no longer matches

**Notes:**
- Two parts. Part 1 is a report only: a table with each stale test, the reason, the proof and what to do. Part 2 makes the changes the user approves.
- Never delete a test because it is slow or always green. Break the code it covers and show that another named test goes red first.
- Billing, permission and tenant-separation tests are checked last, and each deletion there needs its own yes.
- Many of these files match `scripts/lib/billing-paths.txt`, so Part 2 waits for the freeze to lift. Part 1 changes nothing, but its
  break-the-code checks need the local database, so run it when no other session is using that.
- Update `docs/TESTING.md` in the same pass. Its command block still says 397 database tests in 22 files. Eight database test files and two drivers
  (`verify-class-terms`, `verify-coach-wages`) aren't mentioned in it.
- A search for skipped, todo or "only" tests found none, so stale ones won't announce themselves.
- Take in *Bulk database tests can stall CI* and *Driver assertion floors* while there.
- Best done after the admin redesign is live, because that rewrites many drivers, and before *Update Expo*.
