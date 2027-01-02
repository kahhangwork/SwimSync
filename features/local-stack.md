# The local stack

## What it is

Docker runs Supabase (Postgres, auth, kong, the edge runtime, Mailpit); `next dev` serves the admin on :3000 and
Metro serves the Expo app on :8081. UI drivers need all of it at once. Setup and seed logins: `LOCAL_DEV_GUIDE.md`.

## How to reach it

- `supabase start` / `supabase status`; `scripts/db-reset.sh` (never a bare reset — hook-blocked, §7.44).
- `supabase functions serve --env-file supabase/functions/.env --no-verify-jwt`.
- `cd SwimChapterAdmin && npm run dev`; `cd SwimChapterApp && npx expo start --web --port 8081 < /dev/null`.

## How to drive it

- `run-all-drivers.sh --only <driver>` — its preflight names each missing server (§7.84).

## Gotchas

1. **A fresh worktree has no `.env` files (§7.56).** Login never renders and drivers time out like a regression. Copy
   `SwimChapterApp/.env` and `SwimChapterAdmin/.env.local` from the root and check they point at `127.0.0.1:54321`.
2. **A renamed route folder leaves a ghost tab until Metro restarts (§7.81).** After adding, deleting or renaming a
   file under `app/`, restart with `npx expo start --clear`.
3. **Metro can serve a stale bundle (§7.238).** Before believing a fix failed, fetch the served bundle
   (`lazy=false`) and grep for the changed code, not a comment (comments are stripped).
4. **`CI=1 npx expo start` never rebuilds (§7.253).** Start Expo without `CI=1`. On Expo 58 it can also crash (nativewind).
5. **`next dev` dies after hours of hot reloads (§7.332).** Restart it before a long driver batch, with
   `NODE_OPTIONS=--max-old-space-size=8192`.
6. **`next build` or `rm -rf .next` under a live `next dev` breaks every page (§7.182, §7.352).** Stop the dev server
   first, or restart it after. A half-written `.next/types` breaks `tsc`: delete only `.next/types`, server stopped.
7. **A Tailwind config change needs the server stopped and `.next` removed (§7.371).** Compare against a fresh
   `npx tailwindcss` build before debugging the config.
8. **`functions serve` restarts on any file written under `supabase/functions/` (§7.387).** Put probe scripts in the
   scratchpad.
9. **The driver stack can OOM-kill Postgres (§7.239).** Recover with `supabase stop && supabase start`, never a bare
   `start`. Close servers you are not using; prefer `--only` to the full sweep.
10. **RN-web class names differ between dev and an export build (§7.368).** Prove a CSS change meant for RN-web elements
    on `npx expo export -p web` served statically, and select a stable attribute (`html [dir]`), never `css-text-`.
