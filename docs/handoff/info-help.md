# Worktree — information help

**Branch** `feat/information-tooltips` · **Base** local main @ bd291f7c · **Started** 2026-12-20
**Plan** [Information help](docs/plans/INFORMATION_TOOLTIP_PLAN.md) · **Backlog** pending registration from main

## I own
- `supabase/` — **NO**
- Tooltip plan, inventory, coverage, design proposal and plan index entry.
- Shared InfoTip controls and tests in SwimSyncAdmin/components and SwimSyncApp/components, plus the related title and help guidance in DESIGN.md.
- Tooltip-specific lint modules and tests under tools/eslint. Coordinate shared configuration, CI, lint baseline, commit-review checklist, feature pages and drivers with the root owner before edits.
- Admin port 3100 and Expo port 8082 reserved for this worktree. Neither server started. The root session retains the database, Edge Functions and default ports. No drivers or resets in this checkout.

## I must NOT touch
- Root session Wave 16 work including Attendance, Invoices, Packages, shared table infrastructure, DB and any staged files. Reconcile local main and recheck ownership before individual migrations of UI copy.
- HANDOVER.md, PRD.md, BACKLOG.md, drivers/lib.mjs, supabase/config.toml, lib/lessonDates.ts and all copies of attendanceCompleteness.ts.
- No production changes, release actions or full sweep.

## Fixture prefix
`wt-info-help-` for any future authorised fixtures. Include teardown with each fixture.

## To graduate at session close (from the ROOT checkout, on main)
- Register remaining work in BACKLOG.md and point HANDOVER.md to the indexed plan if still active. Update PRD.md only for shipped behaviour.
- Coordinate single-checkout driver verification before landing. Use $commit-review per change and $worktree-close before $update-docs.
- Wave 16 owns local integration of this branch on top of the combined Invoice and Attendance changes. Verify the final integrated tree in one checkout before advancing main. Preserve both the two lint rule IDs in the header and Wave 16's updated counts.
- No drivers, fixtures, DB writes, dev servers, remote pushes or deployments from info-help. Ports 3100 and 8082 are free from this session. Verify accounting-packages and parent-attendance after integration. Check packages-admin, single-child-packages and admin-table-geometry for selectors and layout. Follow HANDOVER §9 for over-cap selection and prior nightly failures. No unsolicited full sweep.
- Record the DESIGN.md contextual help rule and the Expo and Admin InfoTip components. Essential instructions, fixed purchase terms and import retirement stay visible. Include registration, join and referral copy corrections in the root documentation pass as applicable.
- Tests cover help inside forms and overlays, keyboard and native Back handling, exact package headings, and two lint rules. The audit CSV is a snapshot. Review changed copy manually alongside lint. Actual device screen-reader testing remains outstanding.
