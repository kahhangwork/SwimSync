# Put SwimChapter on the App Store and Google Play

**Reviewed on 25 December 2026.** The user agreed to hand steps 5, 6 and 7 to a fresh session, without a release. Nothing else is approved yet. Steps marked **[ONLY YOU]** can't be done by Claude. Every release still needs your word.

Lines marked ⚠ were added by the review. They are for whoever builds the step, so you can skip them.

The [rename](SWIMCHAPTER_RENAME_PLAN.md) follows the [infrastructure checks](../../HANDOVER.md#pending-execution). You lifted the billing freeze on 1 January 2027. The rename and account deletion each still need approval.

## Readiness review

[Round 2, reports A and B](README.md#round-2--product-readiness) contain the account prototype,
store checklist and fictional school walkthrough. Verify these points before the relevant steps.

- Both profiles in `SwimSyncApp/eas.json` select the production environment. Verify the actual
  endpoints and isolate rehearsal data before using a preview for account or billing tests.
- For step 9, resolve cancellation during completion. Check the coach route against store rules. Prove sole-owner recovery before MFA enforcement.
- The seller type is decided and recorded privately. Before review, prove that a deleted reviewer
  can be replaced with a fresh fictional identity without reviving old access. Keep admin factors
  private. Confirm school isolation, payment safety and suppression of real sends independently.

## Decided with you
- **31 December 2026.** Submit with the 125-day wait. Build and test the fallback in step 20 as well, as a server setting, for both stores. The 125-day limit applies to both versions, so contact details never outlast it. Test that with a bill that is never paid and one that is never issued. In the fallback, closing the account and erasing contact details are two steps: sign-in stops at once, and the erasing still waits as step 9 says. Decide how a parent who can't sign in cancels or sees what is owed. Test both versions.
- Reviewers get coach and parent logins only, never an admin login. The QR picture upload is removed in Release 2 of the [PayNow plan](PAYNOW_CHECK_PLAN.md), which must be live before the store builds.
- Rehearse on a separate test system beside a second made-up school that must stay untouched. Then make one sample school on live for reviewers and testers (step 14).
- Keep invoices, credits, payments and packages, with names, and every attendance mark. Erase everything else. The reason for the marks is in the BACKLOG, under *Delete an account*.
- No account is deleted while money is owed, apart from the time limit below. The app saves the request and finishes it once nothing is owed.
- The request ends the child's classes that day and tells the school.
- Unused package lessons or credit don't stop the deletion. The app states only the facts: "Mia has 4 package lessons left. You have S$20.00 in credit. Please contact your school or coach about these." It never mentions refunds. The school gets the same numbers and decides.
- Every deletion finishes within 125 days of the request, even if a bill is still unpaid. That is about a month for the last bill, plus 90 days. The unpaid bill stays on the school's records.
- Parents must be told this clearly, with the real date. Step 9 lists where.
- A parent can cancel while the request is waiting. Nothing has been erased by then. The school adds the child back to a class.
- Remove names from money records 7 years after the bill. The first are due in 2033, so the job is built later and goes in the BACKLOG with a date.
- Coaches have no delete button. The Me tab says to ask the school. Apple may still ask for one.
- Singapore only.
- The name is SwimChapter and the App ID is `com.swimchapter.app`. Replace old public payment links at the SwimChapter launch.
- Names ruled out: SwimSync, SwimSyncSG, SwimBase, SwimFolio and SwimKaki. Other businesses use them or something very close.

## Stage 1: Get ready
1. **[ONLY YOU]** Done: `swimchapter.com` is bought. Connect it only as part of the approved rename.
2. **[ONLY YOU]** Done: the free Expo account is open. The app goes in the organisation `swimchapter-app`.
3. **[ONLY YOU]** Finish the Google Play account.
4. **[ONLY YOU]** List 12 to 15 people with Android phones.

## Stage 2: Build what is missing
5. Fix the photo text and remove camera and microphone access. This doesn't affect paying by PayNow, because the bank's app does the scanning.
   - ⚠ RISK 10, step: agree with the main session first. Edit only `SwimSyncApp/app.json` and one new test file. Don't edit `lib/fenceRules.drift.test.ts`, which `feat/phone-tests` changes. That branch also fixes the headings under the clock on Android 16, and it touches a frozen file, so it must go live before 1 January or wait.
   - Changed on 1 January 2027: nobody picks a photo any more, so `expo-image-picker` and its `app.json` entry are gone. `expo-media-library` stays, because it saves the QR.
   - ⚠ RISK 8, step: give `expo-media-library` a clear `photosPermission`, because its default is the generic text. The iPhone still needs one: the package contains code that can ask to read photos, though the app only asks to add them.
   - ⚠ RISK 8, step: keep CAMERA and RECORD_AUDIO in `android.blockedPermissions`.
   - ⚠ RISK 8, step: leave the app's name out of both texts. Library: "Used only to save the PayNow QR to your photos. Your photos are not read." Saving: "Saves the PayNow QR to your photos, so your bank app can scan it."
   - ⚠ RISK 8, never: block READ or WRITE_EXTERNAL_STORAGE, or remove `expo-media-library`. Android 10 to 12 needs them to save.
   - ⚠ RISK 8, pass/fail: `expo config --type introspect --json` shows no camera or microphone text, no RECORD_AUDIO in `permissions`, both names in `blockedPermissions`, both approved photo texts, and nothing starting "Allow $(PRODUCT_NAME)".
   - ⚠ RISK 8, step: add `lib/devicePermissions.drift.test.ts`. It fails if camera, microphone or scanner code appears, or if an image picker comes back. See it fail once first.
6. Add the build file, live database address and version numbers.
   - ⚠ RISK 7, step: before the first build, set both App IDs to `com.swimchapter.app`, `owner` to `swimchapter-app`, and the final name, `slug` and `scheme`. The App ID can never change after upload.
   - ⚠ RISK 7, pass/fail: `com.swimsync.app` appears nowhere in `app.json` before step 11.
   - ⚠ RISK 7, step: add the app's `reset-password` link to the live Supabase redirect list, and to `supabase/config.toml` in step 10. An unlisted link opens the website instead.
   - ⚠ RISK 6, never: add a package unless it is needed. `package-lock.json` is frozen from 1 January.
   - Found while building: `name` also sets the live website's tab title. `web.name` stays "SwimSync" until step 8. `lib/darkMode.drift.test.ts` needs `userInterfaceStyle` to stay "light".
   - Found while building: `supabase/config.toml` is frozen and shared, so the new addresses are written here for step 10: `swimchapter://reset-password` and `swimchapter:///reset-password`. Expo's `createURL("/reset-password")` gives the one with three slashes in a store build, and today's `swimsync://` entries have two. The phone app's password reset opens the website until both are on the live list. Parent invitations always open the website, because `invite-parent/route.ts` sends its address.
   - Built: `SwimSyncApp/eas.json`. Profile `preview` makes an Android file for step 11's phone checks. Profile `production` makes the store files. Expo keeps the build number and adds 1 each time. Only committed code is built.
   - Left for step 11, because it needs the user signed in to Expo: run `eas init` from `SwimSyncApp/`, commit the project ID it adds, then set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in Expo's `production` environment. Both profiles read that one, so both use the live database.
   - ⚠ RISK 7, pass/fail: before the first build, `eas env:list --environment production` shows the live address, not `127.0.0.1`. A build without it can't sign anyone in.
   - Found while building: the phone app's Account page would say "Build local", because `EXPO_PUBLIC_BUILD_ID` is set only for the website. Decide in step 11.
7. Write the privacy policy and publish it at a permanent address, linked from the app. **[ONLY YOU]** Approve the wording and choose the contact email.
   - ⚠ RISK 4, step: say what is kept, why, and for how long. Include the wait for unpaid bills, the 125-day limit, and emails held by the email company.
   - ⚠ RISK 4, step: read it again against step 9 as built, before releasing.
   - The short policy has been live since 2026-12-25. The full draft is private. See [Publish the full privacy policy with account deletion](../../BACKLOG.md#publish-the-full-privacy-policy-with-account-deletion--s-2026-12-25-store-build-planning).
8. Follow the [SwimChapter rename plan](SWIMCHAPTER_RENAME_PLAN.md). Test the bookmark reminder for sign-in visitors. Retired payment links must never reveal fresh links.
   - ⚠ RISK 7, step: that plan covers the allowed addresses in `public-invoice` and `public-package`. A git push doesn't deploy those.
   - ⚠ RISK 7 MITIGATION — Before the first store upload, verify the built app shows no SwimSync branding or `swimsync.sg` links.
9. Build account deletion: the button, saved request, school notice, automatic finish, email, and the web page Google needs.
   - **Before starting**
     - ⚠ RISK 6, never: start the migration until `db/lesson-order` is on `main`. Write it in the root checkout on a `db/…` branch, with its grants and new types.
   - **Who can ask**
     - ⚠ RISK 9, step: one function, `request_account_deletion()`, takes no ID. It uses the signed-in parent.
     - ⚠ RISK 9, pass/fail: coaches, admins and accounts with no parent record are refused.
     - ⚠ RISK 9, step: confirm with `confirmAction`, because `Alert.alert` does nothing on the web.
   - **What counts as money owed**
     - ⚠ RISK 1, step: one SQL function decides "settled". It needs every bill and debit in every school closed, every month up to the request day billed where the child had lessons, and no package waiting for the school to confirm.
     - ⚠ RISK 1, pass/fail: each of these keeps the request waiting: a lesson not billed yet, an unpaid bill, a partly paid bill, an unconfirmed package, and another school's unpaid bill.
     - ⚠ RISK 1, pass/fail: if the money check fails or returns nothing, the request keeps waiting.
     - ⚠ RISK 1, never: add a "delete anyway" or `force` option.
     - ⚠ RISK 1, step: end classes through the same database path the admin uses. Unmarked past lessons still block Generate.
   - **Finishing on time**
     - ⚠ RISK 2, step: save a latest date with each request. It is required and never moves.
     - ⚠ RISK 2, step: add a daily timer, because the project has none today. It finishes requests that are settled or past their latest date, and records when it last ran.
     - Found while building: "past their latest date" would finish on day 126. The timer must finish a request on its latest date, with a test for that exact day.
     - ⚠ RISK 2, pass/fail: requests finish when a school never bills, when a school is suspended, and when a bill ends by write-off or credit.
     - ⚠ RISK 2, step: add a standing check that no request is past its latest date.
   - **What is erased**
     - ⚠ RISK 3, never: use the hard delete in `delete-admin/route.ts`. It would also delete the parent's packages.
     - ⚠ RISK 4, step: try Supabase's soft delete on the local system first. Its public documents don't say whether the email is wiped, so this is unproven.
     - ⚠ RISK 4, pass/fail: afterwards no email, phone, password or sign-up detail remains in the sign-in tables or their log, signing in fails, and the same email can register again. If soft delete fails this, stop and choose another method before going on.
     - ⚠ RISK 4, step: mark every column in the database "erase", "keep for money" or "not personal". An unmarked column fails a test. Include the old and new values in `audit_log`, and progress updates.
     - ⚠ RISK 3, never: delete the parent's links to the child or school, or rows that hold another family's money. The school reads the parent's name through those links.
     - ⚠ RISK 3 MITIGATION — Before and after deletion, income, bill totals, credit totals and package balances match. The school still sees the parent's name on bills. The current SwimChapter link for an existing bill still opens and the link retired at launch stays invalid.
     - ⚠ RISK 3, step: no email is ever sent to an erased address.
   - **Telling the parent**
     - Show the rule and the real latest date in all of these: the screen before they confirm, the Account page while the request waits, the email after they ask, the web page, the privacy policy, and a parent guide on the guides site.
     - The confirm screen shows dates first: classes end today, then the latest closing date. Money owed, lessons left and credit come below (owner, 31 December).
     - Beside "classes end today", say: "If you change your mind, your school will need to add them back to a class."
     - Before they confirm: "Your account will be deleted once your last bill is paid, and no later than 29 April 2027. Any unpaid bill stays on your school's records."
     - While it waits, the Account page also says what is left to pay.
     - Send a last email when the deletion is finished, before the address is erased. If it can't be sent, try a few times that day and erase anyway. Keep only a note that one email failed, with no name or address. The policy says "we try to email you when it's done" (owner, 31 December).
     - ⚠ RISK 2, pass/fail: the date in the app, the email and the web page is the one saved with the request. The policy and guide say "within 125 days".
   - **Changing their mind**
     - The Account page shows "Keep my account" while the request waits. The school is told, so it can add the child back to a class.
     - ⚠ RISK 2, pass/fail: after a cancel, the timer never erases the account, and details, package lessons and credit are unchanged. Asking again starts a new request with a new date.
     - ⚠ RISK 1, pass/fail: if a cancel and the automatic finish happen at the same moment, only one of them wins, and the account is never half erased.
   - **School notice**
     - ⚠ RISK 9, pass/fail: with a parent in two schools, each school sees only its own children and money. Show it in the admin panel as well as by email.
   - **If Apple objects**
     - ⚠ RISK 6, step: the server decides the wording and the rule, so "pay first" can change without a new phone build. Never rename or remove that function's fields once an app is in the stores.
   - **The web page**
     - ⚠ RISK 11, pass/fail: it opens in a phone browser without the app, explains what is kept, and lets the parent sign in and ask.
10. Verify step 8 shipped separately. After December billing and freeze removal, use `$deploy` for the approved remaining work from steps 5–7 and 9. Add and verify both `swimchapter://reset-password` and `swimchapter:///reset-password` in local and hosted Auth. Finalise the full privacy policy against step 9 as built, obtain owner approval and give any required advance notice. Publish it with account deletion so the live policy describes the feature from its first use. Verify both before store submission. **[ONLY YOU]** Approve each release.
    - ⚠ RISK 6, step: database first, then each function by name, then the apps. Check types before pushing and take a grant dump after.
    - ⚠ RISK 2, pass/fail: the live timer is listed and has run.

## Stage 3: Try it on real phones
11. Build the Android app. Check it on phones with 16 KB memory pages, which Google requires for updates from 1 February 2027.
    - ⚠ RISK 8, pass/fail: the built file asks for no camera and no microphone, and its App ID is `com.swimchapter.app`.
    - ⚠ RISK 8, step: on Android 10 to 12 and on 13 or newer, a parent saves a QR picture. Nobody picks one, so the phone should never ask to read photos. The phone tests can't check this, because they run inside Expo Go.
12. **[ONLY YOU]** Confirm the eligible Apple Developer account type and fee before enrolling. Enrol only when ready to start the first iPhone build and after spending approval.
13. Build the iPhone app and send it to TestFlight, Apple's testing app. Your own phone needs no Apple review.
    - ⚠ RISK 8, pass/fail: the built file has no camera or microphone text, and both photo texts are the approved ones from step 5.
14. Make a sample school on the live system, for reviewers and testers. **[ONLY YOU]** Approve it first, because it is live data. *Moved up, so nobody tests deletion on a real account.*
    - ⚠ RISK 5, step: make a coach login and two parent logins: one owes nothing, one has a bill. Have a script that makes them again after a reviewer deletes one.
    - ⚠ RISK 12, step: make its bills only from the sample school's own admin login, and leave it out of platform totals.
    - ⚠ RISK 12, step: it sends no real bills, reminders or WhatsApp messages. Sign-in and password reset emails still reach the tester who asked. Its PayNow number is the owner's, so a payment made by mistake reaches them.
    - ⚠ RISK 12, never: put testers in Little Orcas or Epic Swim.
15. **[ONLY YOU]** On your own phone, try sign-in, attendance, saving the PayNow QR, password reset and account deletion.
    - ⚠ RISK 5, never: test deletion with your own login or a real family's. Use a sample parent.
    - ⚠ RISK 7, pass/fail: the reset email opens the app, not the website.

## Stage 4: Fill in the store pages
16. Make the screenshots, 512 × 512 icon, 1024 × 500 banner and descriptions. Avoid the words "for kids", which Apple reserves for children's apps.
17. Prepare answers for the data, age rating and audience forms. The audience is adults. **[ONLY YOU]** Check and submit them, because they are legal statements in your name.
    - ⚠ RISK 11, step: write the answers from the built files, not from memory. Include what is kept after deletion, why, and the latest date.
    - ⚠ RISK 11, step: tell Apple's reviewer that parents pay schools outside the app, how deletion waits for a bill, and what each login shows.

## Stage 5: Submit
18. **[ONLY YOU]** Invite the 12 testers to the sample school and keep them in the test for 14 days in a row. Then ask Google for permission to publish, usually up to 7 days.
19. **[ONLY YOU]** Press Submit on each store, or tell Claude to. Apple reviews 90% within 48 hours. Google can take 7 days or longer. The iPhone app can go first.
    - ⚠ RISK 11, pass/fail: Singapore is the only country chosen on both stores.
20. If a store rejects the app, Claude fixes the reason and you resubmit. If Apple or Google objects to "pay first", switch to closing the account at once and keeping contact details until the bill is paid, or day 125 at the latest.

## After launch
- Phone fixes need a new build and a store review. Database changes must keep working for people on an older phone version.
- **Total cost:** US$124 in the first year for the stores, then US$99 a year, plus the web addresses.
- **Not in this plan:** push notifications, and an in-app camera. A camera could be added later, for example to scan a school's join code. It would need a new build and store review.

## Gate before each commit
Most important first. A box that can't be ticked stops the work. Boxes for RISK 1, 2, 3, 4 and 9, and the `db/lesson-order` box, start with step 9. The old App ID box starts with step 6.
- [ ] RISK 1: every way of owing money keeps the request waiting, and so does an error.
- [ ] RISK 2: every request has a latest date, and the timer tests pass.
- [ ] RISK 3: money totals match before and after, and the school still sees the parent's name.
- [ ] RISK 4: nothing personal is left, and every column is marked.
- [ ] RISK 8: the build settings show no camera or microphone, and the new test was seen failing first.
- [ ] RISK 9: staff are refused, and no school sees another school's money.
- [ ] RISK 6 and 7: `db/lesson-order` landed first, and the old App ID is gone.
- [ ] Lint, no-comments, typecheck and all tests pass. The Deno suite passes twice.

## Notes for the session that builds this
Read on 25 December 2026. Check again before submitting.
- **Tools:** SDK 58 targets Android API 36, which Google requires. This Mac has Xcode 27.3. `eas` is not installed, and `adb` is not on the path.
- **Live address:** `.env` is not in git, so a cloud build won't see it. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` as Expo environment variables. That needs the user signed in to Expo.
- **App icon:** `assets/icon.png` is 1024 x 1024 with no transparency, so it suits Apple. The splash picture is 512, and Expo suggests 1024.
- **Personal data, for the policy and forms:** parent's name, email, phone, address and postal code. Child's name, date of birth, gender and notes. Attendance, progress, packages, bills and payments. A school's uploaded QR picture. Read the tables to complete this list. Companies that handle it include Supabase, Vercel and Resend.
- **Apple:** [review guidelines](https://developer.apple.com/app-store/review/guidelines/) (3.1.3(e) for lessons paid outside the app, 4.1(c) for names), [account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [privacy details](https://developer.apple.com/app-store/app-privacy-details/), [screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) (Apple's pages disagree on the size).
- **Google:** [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111), [user data policy](https://support.google.com/googleplay/android-developer/answer/9888076) (freezing is not deletion), [data safety form](https://support.google.com/googleplay/android-developer/answer/10787469), [trader status](https://support.google.com/googleplay/android-developer/answer/17594752), [12 testers](https://support.google.com/googleplay/android-developer/answer/14151465).
- **Singapore:** [tax records](https://www.iras.gov.sg/taxes/corporate-income-tax/basics-of-corporate-income-tax/record-keeping-requirements), [data law guidelines, revised 29 April 2026](https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/advisory-guidelines/ag-on-key-concepts/advisory-guidelines-on-key-concepts-in-the-pdpa-17-may-2022.pdf), chapter 18.
