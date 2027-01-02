---
name: update-guides
description: Maintain SwimSync's customer guides and What's new release notes on demand. Use for a customer guide refresh, full guide audit or read-only coverage status. Internal session documentation stays with update-docs.
---

# Customer guides and release notes

Run from the repository root when requested. Keep one current guide per task.
This runs independently of feature development and session close.

## Establish coverage

Run `git status --short --branch` and `node .claude/skills/update-guides/scripts/status.mjs`.
The helper reads the checkout's [checkpoint](../../../SwimChapterDocs/reviewed-release.json)
and uses [release history](../../../docs/RELEASES.md) to verify the remote tags.
Local `swimsync-live` can be stale. If verification fails, report unknown coverage
and leave the checkpoint intact. Never reset it to bypass a mismatch.

- **status** is read-only. Report the last reviewed and latest verified product
  releases, the count and range awaiting review, and whether a first audit is due.
  Distinguish local or uncommitted coverage from published guides. A pending
  release may need no edits. Stop before writing, installing or building.
- **audit** checks every guide, including menus, screenshots, role boundaries
  and missing tasks. Review pending releases even during an audit.
- **No argument** reviews pending releases. A null checkpoint starts the first
  full audit. If nothing is pending, report that and stop.

## Review the released behaviour

1. Pin the reported target version and SHA. Check that the checkout includes that
   commit and the latest guides on main. Inspect any later or uncommitted changes
   separately. Use `git show <target>:<path>` for released source. If product
   changes are live without a verified release, flag them for reconciliation.
   Preserve unrelated work.
2. For each pending release in order, compare consecutive release SHAs with
   `git diff --name-status <previous> <next>`. Check shared components, mobile,
   admin, functions, migrations and settings. Use the baseline as a starting
   snapshot. Review each interval even when later changes cancelled an earlier one.
   Use available private summary and guide-impact fields as leads only. Where
   drafts are missing, use the diff and deployment log. Keep private records,
   proof, identities and commit messages out of customer content.
3. Group affected tasks by parent, coach and admin. Read the relevant feature
   maps, screens and rules at the target. Confirm availability against deployment
   and activation records. Leave unreleased, disabled and future behaviour out.
   Flag uncertain availability. Correct dangerous or irreversible instructions
   first and alert the user promptly.
4. Follow [WRITING.md](../../../SwimChapterDocs/WRITING.md). Update each affected
   guide once to the final workflow. Add missing tasks, remove obsolete steps,
   repair incoming links and check images against the screen. Use the documented
   demo capture procedure only when safe and permitted. Flag stale images that
   cannot be replaced. Check unchanged labels in context since CI can find the
   same words on a different screen.

## What's new

Keep one collection of approved public copy in `SwimChapterDocs/src`, outside
the guide directory. Reuse existing entries by version and topic on retries.
For the first notes, create the collection and a shared Astro renderer for the
affected roles. Use `/<role>/whats-new/` in the existing guide tree, link from
that role's start page and check the menu and search. Create a page only when
its audience has news. Parent and coach menus include their whole folders.
For admin, add a single link to the admin sidebar using `src/sections.mjs`
and `astro.config.mjs`. Generating a group for all of `admin/` would duplicate
the existing groups. Filter at build time. Keep each audience's links within its
own guides. Check rendered links separately from the Markdown checker.

- Write short, original entries for meaningful improvements, changed workflows
  and consequential fixes. Include the verified version, release date in Singapore,
  audience, what changed, how it helps and any action or deadline. Verify the date
  against the release tag or deployment record. Link to the current guide.
- Put newest first. Skip internal changes and trivial fixes. On first review,
  select useful highlights from verified history. Skip superseded instructions.
  Keep historical notes intelligible without preserving old guides.
- Explain omissions briefly in the review summary. Never publish raw release
  records, automatically turn each commit into news or announce a feature
  before it becomes available.

## Finish one batch

Run `npm --prefix SwimChapterDocs test`, `npm --prefix SwimChapterDocs run check`
and `npm --prefix SwimChapterDocs run build`. Inspect affected built pages, links
and role filtering. Report guide and release-note changes, intentional skips,
outstanding screenshots and failed checks. Present the changes for review.

Only after covering every pending release and resolving gaps, rerun status.
If the target changed, finish the new range before advancing. Copy only the
verified `target` object (version and full SHA) into the checkpoint. Run status
again and confirm the same target and zero pending. Include the checkpoint in
the same reviewed change as the guide and note updates, including when every
release was an intentional skip. Leave the prior checkpoint on partial work,
failed checks or a report-only request. Follow the normal branch and commit
review process. This skill grants no permission to publish, push or deploy.
Report local completion separately from live verification.
