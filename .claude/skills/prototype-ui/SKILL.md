---
name: prototype-ui
description: Settle a UI question by looking, not by describing. Builds 2-3 working variants of one screen on a throwaway local branch, screenshots them side by side, lets the user pick, then rebuilds the pick properly. Use when the user asks "what would it look like", wants options for a layout or control, or a plan hinges on how a screen should look. Not for a change whose look is already decided.
---

# prototype-ui — build two or three, look, pick one, throw them away

**The picture is the deliverable, not the code.** Nothing on a prototype branch ships: the pick is rebuilt from `main`.

## 1. Name the one question

Write it in a sentence the pictures can answer: *"Where does the pay warning go on the lesson page?"* Two questions are two
prototypes. If `DESIGN.md` already answers it, say so and stop.

## 2. Branch

```bash
git status --short                       # must be empty
git rev-parse --abbrev-ref HEAD          # where to come back to
git checkout -b prototype/<name>         # local only: the hook refuses to push a prototype/ branch
```

## 3. Build two or three variants that differ in kind

- Change structure, not shade: a line, a confirm and a banner are three variants; three paddings are one.
- Include what exists today as variant A when the question is whether to change it.
- Switch on one value, so one build shows them all:

```tsx
const v = typeof window === "undefined" ? "a" : (localStorage.getItem("prototype") ?? "a");
```

- Use `DESIGN.md` tokens and the shared components, or the pick will not survive the rebuild.
- Skip tests, error paths and the second app. Never add a migration, a package or an API route: fake the data in the component.

## 4. Screenshot them

Both servers and the local stack must be up (`run-ui-playwright`, section 1). From `.claude/skills/run-ui-playwright/drivers/`:

```bash
node prototype-shots.mjs --app admin --path /substitutes --until "Assign a substitute" --variants a,b
```

`--until` is text only the loaded screen has: a page title is also in the sidebar, and shows before the data. It logs in as the seed coach-admin, loads no fixture and never resets. `--press "<label>"` (repeatable) reaches a state behind a
button; the coach and parent app need it for nested screens. It fails when two variants come out identical.
Never use `run-all-drivers.sh` here: it resets the shared database.

**Open `side-by-side.png` yourself first.** A variant that is cut off, empty or still loading is not an option.

**Then commit and leave the branch, before you ask.** Uncommitted prototype edits follow you to the next branch, and nothing refuses them there:

```bash
git add <the files you changed>
# Use /commit-review to commit locally on this prototype branch.
git checkout <where you came from>
```

## 5. The user picks

Show the sheet with one line per variant: what it costs and what it makes easier. Put your recommendation first. "None" and "A's layout with
B's wording" are answers. Away or unattended: stop here and leave the question for them.

## 6. Throw it away and build the pick

```bash
git branch -D prototype/<name>           # after the user has picked; the sheet is the record
```

Then build the pick on a normal branch from `main`, with tests, against `DESIGN.md`, through `/commit-review`. Do not cherry-pick the
prototype. A rule the pick sets for other screens goes into `DESIGN.md` in that same change.

`/session-close` checks that `git branch --list 'prototype/*'` is empty. Still undecided? Leave the branch and tell the user its name.
