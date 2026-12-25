# Handoff — phone app preparation (worktree phone-prep)

**Branch:** feat/phone-prep · **Landed:** everything after 845cc995 up to e24a9b1b · **Live:** v1.4.5, 2026-12-25

BACKLOG and PRD already hold the main text (7e78e0a4). This is what they do not hold yet.

## To graduate

1. **PRD.md §7.10** says the phone QR and the birthday picker are "built 2026-12-25, not released". The code went live with
   v1.4.5. Parents still see neither until there is a store build, because the website keeps its own QR and date box.
2. **PRD.md or the release notes:** a school name with an accent or non-Latin letters used to give the PayNow QR a wrong checksum,
   on the live web too. The name in the QR now keeps only plain letters, digits
   and punctuation, or is "NA" if nothing is left. On 2026-12-25 none of the
   3 schools on prod had such a name.
3. **docs/ARCHITECTURE.md §10**, new files:
   - `SwimSyncApp/lib/qrPicture.ts`: draws the QR as a PNG without a canvas, for phones. The web keeps `toDataURL`.
   - `SwimSyncApp/lib/pickerDate.ts`: turns the picker's date into a day by the phone's own clock, on purpose. `toSgDate()` there
     gives a parent in Auckland the day before.
   - `SwimSyncApp/components/ui/DateField.tsx`: iPhone wheel, Android calendar, web date box.
   - `scripts/phone-tests.sh`, `scripts/lib/read-qr.swift`, `SwimSyncApp/.maestro/`: the phone tests.
4. **BACKLOG.md, new S item:** one command that runs every static check CI runs. This session ran a hand-picked list, missed
   `check-sg-tz-assert.sh`, and put a red check on local main. Another session found it.
5. **docs/plans/FENCE_RULINGS.tsv:266** quotes a test this work renamed. "no Share.share and no expo-clipboard" is now "sharing uses the web
   APIs: no Share.share", and `PHONE_ONLY` in the same file covers `expo-clipboard`.

## Accepted on purpose

- The phone tests run in Expo Go. Photo permission in a real store build is unproven (already in BACKLOG).
- The script does not check the iPhone simulator's time zone itself. It was checked once by hand (`docs/TESTING.md`).
- If installing Expo Go on the emulator fails, the emulator is left without it. The script says so, and a rerun fixes it.
- With no time zone data on the Mac, the script leaves an empty temporary folder when it refuses.

## Checked by the user

- Before and after pictures approved, 2026-12-25.
- A real bank app read a QR drawn by `lib/qrPicture.ts`: S$1.00 and the reference were filled in, and the review screen showed the
  registered name of the number's owner.

## Left on this Mac

- Maestro in `~/.maestro`, the iOS 27.3 simulator and a simulator named "SwimSync phone tests". The phone tests use all three.
- Shared database: nothing. The test family `a10e0000-` is deleted, and ports 3000, 8081 and 8181 are free.
