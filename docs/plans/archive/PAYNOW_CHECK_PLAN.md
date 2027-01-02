# Payment QRs only from a checked PayNow number

Three releases, in order. Each needs your word and goes through `/deploy`. No bill amount, billing engine or saved number changes.

**Your decisions (1 January 2027):** the old number stays in use until the admin confirms the account name. A first number isn't used until it is confirmed.

**Approved on 1 January 2027**, with the shared local database and one new admin package, `qrcode`.

Lines marked ⚠ come from the risk review. They are for whoever builds the step, so you can skip them.

## Release 1: number check and test QR · live as v1.5.9, 1 January 2027

Done, with one exception in step 5: an admin without billing access still sees "QR image added" as done while a number waits. Release 2 removes that line. See [deployment 216](../../DEPLOYMENT.md) and [ARCHITECTURE §6am](../../ARCHITECTURE.md).

1. Wait for the Cloudflare release first, because both change the admin `package.json` and lock file.
   - ⚠ RISK 13, pass/fail: `main` has the Cloudflare merge before `qrcode` is added, and the admin's `npm ci` passes after.
2. Database, on `db/paynow-check` in the root checkout.
   - Mobile: exactly 8 digits.
   - UEN: 8 digits + letter, or 4-digit year + 5 digits + letter, or T/S/R + 2 digits + 2 letters + 4 digits + letter. Source: [the tax authority's file specification](https://www.iras.gov.sg/media/docs/default-source/uploadedfiles/pdf/file-specification-in-text.pdf?sfvrsn=bbe67286_0).
   - Also accept PayNow's optional 3 letters or digits after a UEN. Source: [DBS](https://www.dbs.com.sg/sme/paynow).
   - A mistyped digit can still look valid. I found no official formula for the last letter, so only the test scan catches that.
   - A new table holds the number waiting to be checked. Only the school's billing admins can read it.
   - Three actions for billing editors: save as waiting, confirm, discard. Confirming records who and when.
   - A browser can still clear a number in use, but can't write a new one directly.
   - ⚠ RISK 1, never: change a school's number in the migration, or move one into the waiting table. Only the confirm action writes a number to `tenants`.
   - ⚠ RISK 1, pass/fail: after save and after discard, `tenants.paynow_*` is unchanged.
   - ⚠ RISK 1, step: just before the push, count live numbers that fail the exact new rule, read-only. It must be 0.
   - ⚠ RISK 3, step: only the save action cleans input. It strips spaces and a leading +65, puts the 9 or 10 UEN characters in capitals, and keeps the 3 extra characters as typed.
   - ⚠ RISK 3, pass/fail: every valid shape is stored and every wrong one refused, with spaces, +65 and lowercase extras covered.
   - ⚠ RISK 4, pass/fail: confirm needs the exact number tested. Confirming an older number after a new save is refused.
   - ⚠ RISK 6, pass/fail: a billing viewer sees 1 waiting row. A parent, a non-billing admin and another school's admin see 0 and can't use the actions. Signed-out visitors get nothing.
   - ⚠ RISK 7, step: start `guard_tenant_columns()` from the live body, compare it with production, and show that only the PayNow rule changed. Platform admins are refused a direct write too.
   - ⚠ RISK 7, step: write an undo file and run it locally: apply, undo, apply again.
3. Admin, Settings → Invoices and PayNow: UEN and mobile each get their own box, outside the shared Save bar.
   - A wrong format is refused with a plain message. Today it saves with a warning.
   - After saving, a test QR for S$0.01 appears with the reference TEST: "Check the account name, then leave without paying."
   - Two buttons: **The name is right** and **Discard**. The old number shows as still in use.
   - Each number is tested by itself. The page says which one bills use.
   - A number already in use stays in use. It can be tested again at any time.
   - ⚠ RISK 3, step: show the database's refusal on the screen, so the rule lives in one place.
   - ⚠ RISK 4, step: build the test QR from the saved value, never from the text box. Confirm sends that same value.
   - ⚠ RISK 1, step: clearing a number asks first, and says what unpaid bills will show next: the other number, or no PayNow.
4. Give the admin a copy of `SwimSyncApp/lib/paynow.ts`, with a test that fails if the two differ. Delete the unused PayNow save in `useTenantBilling.ts`.
5. Setup checklist: PayNow isn't done while a number is only waiting. The line says the number still needs checking.
6. Public invoice and package pages: if no QR can be made, show the PayNow number, amount and reference as text, not "not found". Both pages already receive the number, so no function changes.
   - ⚠ RISK 8, step: build the QR separately, so a QR failure never changes the page.
   - ⚠ RISK 8, pass/fail: a test on each page fails on today's code, then passes.
7. Update the *Set up PayNow* guide, PRD 7.10 and 7.21, `verify-invoice-admin` and `verify-paynow-fallback`.
   - ⚠ RISK 10, step: `verify-paynow-fallback` stores a 9-digit number twice. Case B gets it through a changed network reply. The coach part uses a valid number.
   - ⚠ RISK 10, never: delete a failing PayNow check. Rewrite it, including the direct write in `roles_money.test.sql`.
8. Show you pictures of every new screen. Then you scan one test QR from the local build with your own bank app.
   - ⚠ RISK 9, step: pictures use made-up numbers. Your real number is typed only for the scan, never captured, then cleared.
   - ⚠ RISK 9, pass/fail: search the changes for number-shaped text. Every hit is a known made-up number.
9. Release the database first, then the apps, in one run.
   - For those few minutes, the live admin page refuses a PayNow change and says to reload later. Bills aren't affected.
   - ⚠ RISK 5, never: undo the database change if the apps fail. Fix the apps instead.
   - ⚠ RISK 5, pass/fail: the served admin site contains text only the new box has.
   - ⚠ RISK 1, pass/fail: live counts are the same before and after. Never print a number.
   - ⚠ RISK 6, step: take a live permission dump afterwards.

## Release 2: remove the picture · live as v1.5.11, 1 January 2027

1. Repeat the live count, read-only. Stop if a school has a picture but no number that can make a QR. On 1 January 2027: 3 schools, 1 picture, and that school has a working number. Repeated that evening before the build, with the same answer. Repeat it once more just before the release.
2. Coach app: remove the upload and its storage code. The PayNow popup says whether a number is set and where to add one.
3. Parent app: remove the picture. Keep Save QR, Copy PayNow ID and the text details.
4. Admin: remove "QR image added" from the setup checklist.
   - ⚠ RISK 2, pass/fail: no code in either app reads `paynow_qr_url`, apart from the generated types.
5. Remove `expo-image-picker` and its `app.json` entry. Keep `expo-media-library`, the saving text, and the camera and microphone blocks.
   - The iPhone still needs a photo library text. You chose: "Used only to save the PayNow QR to your photos. Your photos are not read."
   - ⚠ RISK 11, pass/fail: compare the built permission lists before and after. Nothing that saving needs is gone.
6. Update the store plan (steps 5, 11 and 13), PRD, guides, `devicePermissions.drift.test.ts`, `verify-paynow-fallback`, `verify-app-coach-settings` and the unit tests.
7. Show you pictures. This release has no database change.

## Release 3: retire the stored pictures · live as v1.5.12, 1 January 2027

Finished on 2 January 2027: the owner deleted the 2 pictures (step C), the live store is empty, and all 3 old links return 400. See [deployment 217](../../DEPLOYMENT.md).

Before that, live had 2 stored pictures, both in older folders. Only 1 school links to a picture.

Both database changes go out together, straight after Release 2 is confirmed live. You dropped the one-day wait on 1 January 2027.

- **Release 2** ships from `feat/paynow-remove-picture`, which holds neither migration.
- **Release 3** ships from `db/paynow-drop-picture-column`.

1. Check that Release 2 is live and no tester has an older phone build.
   - ⚠ RISK 2, never: drop the column while live code reads it. The Pay screen would fail for every parent.
   - ⚠ RISK 2, accepted: a tab opened before Release 2 can't load Pay until it reloads.
   - ⚠ The frozen Vercel version reads the column too. After the drop, going back to Vercel needs a current release there first ([steps](../../../features/deploy.md#after-the-switch-going-back-to-vercel)).
   - ⚠ The same goes for Cloudflare: never roll back past Release 2 without running the `20270102000100` undo first.
2. Save the old links (step A below), before the release.
3. With your word, release both migrations.
   - `20270101000400` makes the picture store private and removes its four access rules. Its undo restores them exactly.
   - `20270102000100` drops `tenants.paynow_qr_url`. Its undo brings back an empty column, not the old link.
   - ⚠ RISK 12, pass/fail: every old link fails straight away, and again an hour later in case of cached copies (step B).
4. **Ask you separately before deleting** (step C). I'll offer to keep a private copy first.

### Steps for the old links and pictures

Run these in `bash`, from the root checkout. Each block starts fresh, so it can run on another day. They print status codes and counts, never a link.

**A. Before the release:** save the links and see them open. Expect `200` three times: two pictures, and the link the school saved.

```bash
umask 077; L="$HOME/Backups/SwimSync/paynow-old-links.txt"; P=https://cdmjeyauhxcgulhbxmsb.supabase.co/storage/v1/object/public/paynow-qr
scripts/prod-query-ro.sh "select '$P/' || name as link from storage.objects where bucket_id = 'paynow-qr' union all select paynow_qr_url from tenants where paynow_qr_url <> ''" \
  | python3 -I -c 'import json,sys; [print(r["link"]) for r in json.load(sys.stdin)["rows"]]' > "$L"
while read -r u; do curl -s -o /dev/null -w '%{http_code}\n' "$u"; done < "$L"
```

**B1. Straight after:** the extra text skips any cached copy. Expect `400` three times. Anything else means the change failed: stop.

```bash
L="$HOME/Backups/SwimSync/paynow-old-links.txt"
while read -r u; do case "$u" in *\?*) c="&";; *) c="?";; esac; curl -s -o /dev/null -w '%{http_code}\n' "$u${c}check=$RANDOM$RANDOM"; done < "$L"
```

**B2. An hour later:** the links exactly as saved. Expect `400` three times. A `200` is a saved copy, and waiting doesn't clear it: the old links still opened 13 hours after the store became private. Delete the files (step C) or [purge the cache](https://supabase.com/docs/guides/storage/cdn/purge-cdn-cache).

```bash
L="$HOME/Backups/SwimSync/paynow-old-links.txt"
while read -r u; do curl -s -o /dev/null -w '%{http_code}\n' "$u"; done < "$L"
```

**C. Done on 2 January 2027. Only after you say yes to deleting.** Three blocks. Stop if one doesn't show what it should.

C1. Keep a private copy, if you want one. Expect 2 files, neither empty.

```bash
umask 077; supabase storage cp -r ss:///paynow-qr "$HOME/Backups/SwimSync/paynow-pictures" --experimental --remote
find "$HOME/Backups/SwimSync/paynow-pictures" -type f -size +0 | wc -l
```

C2. List the files to delete. Expect 2.

```bash
umask 077; L="$HOME/Backups/SwimSync/paynow-old-links.txt"
sed -nE 's#.*/public/(paynow-qr/[^?]+)$#ss:///\1#p' "$L" | sort -u > "$L.names"; wc -l < "$L.names"
```

C3. Delete them through the storage service, never with SQL. It can't be undone. It asks before deleting, so the owner answers in their own terminal. Expect 0 left.

```bash
L="$HOME/Backups/SwimSync/paynow-old-links.txt"
supabase storage rm --experimental --remote $(cat "$L.names")
scripts/prod-query-ro.sh "select count(*) from storage.objects where bucket_id = 'paynow-qr'"
```

- ⚠ Never use `rm -r` here. Tried locally on 1 January 2027: it deletes the store itself too, and then the undo has nothing to reopen.
- Keep `paynow-old-links.txt` until the pictures are deleted. It is the only record of the saved link once the column is gone. Then delete it and its `.names` file.

## Gate before each commit

- [ ] RISK 1: only confirm puts a number on bills, and no saved number moved.
- [ ] RISK 4: the test QR comes from the saved value, and both copies of `paynow.ts` match.
- [ ] RISK 8: both public pages show the text details.
- [ ] RISK 2: nothing reads `paynow_qr_url` before the drop.
- [ ] RISK 9: no real number in the changes, pictures or commit message.
- [ ] Each new test was seen to fail without its code.
- [ ] Database tests, both apps' tests and type checks, `check-db-types.sh` and the chosen browser tests pass. If anything under `supabase/functions` changed, its tests pass twice.
- [ ] `AuthGuard.tsx`, `Sidebar.tsx` and the admin reset-password page are untouched.
