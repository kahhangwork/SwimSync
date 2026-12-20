# Stricter contact phone validation

2026-12-20 · Web validation and merge recovery live, database enforcement staged · Follow-up to [Student details and international phone numbers](STUDENT_DETAILS_AND_PHONE_PLAN.md). Conversion is complete. Leave historical data and the dummy coach alone. See DEPLOYMENT #164. Enabling the database triggers requires separate approval.

### Shipped checks and remaining enforcement work

**Rollback order.** Revert the admin web app to a build that calls only `merge_students` and verify it before running the merge DOWN script. The script removes `student_merge_contact`, which the current admin needs to review and submit a merge. Refresh open admin tabs. Keep the completed conversion intact.

The deployed migration is `20261220000300_contact_merge.sql`. Its DOWN script restored both previous function bodies and grants in a transactional rehearsal. The public `student_merge_contact` RPC checks both student versions and the parent links on each action. The existing `merge_students` signature remains available. SQL checks shape only. The web editor additionally validates the numbering plan.

Run `scripts/test-contact-contract.sh` on the local seed stack. It installs the staged checks inside transactions after creating historical examples, then rolls back. The app tests use the same `scripts/contact-phone-cases.json` inputs. The parent-claim, contact-details and app-auth browser flows passed locally. Separate synthetic browser runs verified refusal, correction and confirmed clearing with a fresh review.

Both web bundles were verified. Before enabling enforcement, rehearse recovery from a pre-update tab. Move the staged historical setup into the isolated test bootstrap before installing the permanent triggers. Do not ship a test exception or add a second copy of the triggers. The current SQL file under `scripts/` is not an applied migration. Use a separately approved migration with a DOWN script that removes only the two enforcement triggers and their trigger function.

### 1. Define and prove the write contract

Limit enforcement to `profiles.phone` and `students.provisional_contact_phone`. Preserve required fields and optional clearing to SQL null. Keep PayNow, login, address, billing, claim matching and referral rules unchanged.

**⚠ RISK 3 MITIGATION** Apply the pinned `libphonenumber-js/max` validity check and require Singapore national numbers to match `[3689][0-9]{7}`. Reject Singapore service formats including 1800, 1900, 800 and 7000. Test full numbers with the correct calling code and length. Do not blacklist every number starting with 800 or confuse international `+800` with Singapore `+65`. Preserve valid international contacts in the existing E.164 envelope.

Run identical vectors against both `contactPhone.ts` copies, `phoneDraft`, `usePhoneInput` and final submission. Cover typing, paste, country changes, blur, `+`, `00`, local Singapore forms, valid 3-prefix, landline, mobile and foreign numbers, malformed inputs and extensions. Verify parser package versions and existing file parity tests. An invalid draft must stay visible and block saving.

**⚠ RISK 4 MITIGATION** Separate write eligibility from legacy display and matching where necessary. Preserve unchanged phones byte-for-byte through name-only edits, including whitespace, malformed values and existing service numbers. Check `blankToNull` and RPC trimming explicitly. Require intentional edits for replacement or clearing. Test exact claim, duplicate and referral outcomes and invoice/package WhatsApp destinations, including equal suffixes across countries. Never send messages or infer a destination from a suffix.

### 2. Provide safe merge recovery

Inspect local `pg_get_functiondef`, trigger definitions, policies and grants for `merge_students`, student contact updates, claim locks and audit. Capture function attributes and ACLs before changing anything. Keep existing merge eligibility and survivor selection in SQL.

**⚠ RISK 1 MITIGATION** Under the merge transaction’s locks, check the actual value that would fill a missing survivor phone. Refuse a noncanonical inherited value with a distinct recoverable error before any lasting mutation. Preserve normal merges when the survivor already has a phone or the duplicate has none. Perform pinned-parser validation in the admin review for shape-valid but invalid legacy numbers, and bind the reviewed contact state to the merge attempt so concurrent changes require fresh review. Document SQL’s shape-only limit.

Add a narrowly scoped correction action in `useMerge` and the merge dialog, including linked students whose normal `useContact` editor shows only parent profiles. Identify the duplicate and label its provisional phone explicitly. Require correction or confirmed clearing, then reload and require a fresh merge attempt. Never silently clear, automatically retry, unlink a parent or write `profiles.phone`.

Authorise recovery in SQL using existing tenant and edit permissions. Recheck both records, versions, pending claims and merge eligibility under lock. Reject stale edits and zero-row writes. Preserve audit and expose no cross-tenant contact details. Test linked and unlinked duplicates, view-only users, unrelated tenants, pending claims, concurrent edits and both recovery choices. Assert failed merges leave both students, parent links, dependent rows and merge audit unchanged. Verify successful retry exactly once.

### 3. Validate every web writer before side effects

**⚠ RISK 2 MITIGATION** Trace registration, invite acceptance, Contact Details, trial and student creation, provisional and linked-parent editors, coach creation and admin invitations through their repositories, RPCs and API routes. Validate before signup, password updates, invitation creation or parallel saves. Test invalid submissions produce zero writes, including direct API requests.

Inject failures after account creation, after password save and on either branch of Contact Details’ parallel save. Verify accurate recovery instructions, no false success, no repeated password change and no duplicate account or invitation. Exercise signup with and without an immediate session. Map phone-specific database failures to actionable field errors without mislabelling other `23514` failures.

### 4. Stage database enforcement and rehearse

**⚠ RISK 5 MITIGATION** Keep `scripts/student-phone-contract.sql` outside migrations until compatible. Use root `db/…` branches, one schema change at a time. Land any backward-compatible merge recovery expansion before dependent UI, preserving the existing callable signature. Hold the stricter contract separately until both web bundles and recovery are verified.

Check final inserted and changed values with row-level AFTER triggers, including upserts. Preserve null and unchanged legacy values. Require canonical international shape and the Singapore rule. Never guess a country in SQL. Test both tables, direct writes, service-role writers, `set_parent_contact`, `add_unclaimed_student`, merge and mixed batch rollback.

Rehearse on isolated synthetic data seeded before enforcement. Preserve the distinct-format household assertion in `referrals.test.sql` and incomplete-phone correction in `fixtures-contact-details.sql` and `verify-contact-details.mjs`. Prove historical preconditions before exercising them. No production bypass or bulk update. Run UP, DOWN, compare prior definitions and grants, rerun baseline tests, then reapply UP.

### 5. Verify and release separately

Prove each new regression test fails without its fix. Run pgTAP, HTTP signup and grant checks, both app suites and typechecks, generated type checks, fixture roundtrip and affected individual UI drivers. Respect shared database and overnight restrictions. No full sweep without a request.

**⚠ RISK 5 MITIGATION** Rehearse stale web tabs submitting old payloads, refresh and recovery. No permanent support for older releases. Verify both served bundles by unique strings before separately approved enforcement. Check trusted hooks, pending migrations, function drift and the billing freeze covering all migrations. Last billing-path push day is 2026-12-25. Use `$deploy`, verify remote grants after privilege changes and keep private data out of reports. Roll back enforcement before withdrawing client support. Never reverse the completed conversion.

### Verified for the web release

- [x] Failed merges preserve the records. Correction and confirmed clearing require a fresh review and leave the parent profile intact.
- [x] Invalid submissions stop before signup or invitation. Tests cover partial account creation and address or profile write failures.
- [x] Shared Singapore and international cases pass both parsers and the staged SQL checks. Unchanged historical phones survive.
- [x] Matching, WhatsApp destinations, permissions, historical examples, app suites, types and rollback were checked. See DEPLOYMENT #164.

### Pre-commit gate for database enforcement

Each unchecked item blocks enforcement.

- [ ] Rehearse a stale tab submitting a legacy value, refresh and retry without duplicate accounts or lost edits.
- [ ] Prepare synthetic legacy records before installing the permanent triggers. Run the suites and fixtures with enforcement active.
- [ ] Prove the enforcement migration and its own rollback independently. Verify grants, types and affected drivers.
- [ ] Confirm freeze clearance and explicit approval before shipping enforcement.
