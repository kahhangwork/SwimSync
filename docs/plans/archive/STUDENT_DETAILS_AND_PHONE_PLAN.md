# Student details and international phone numbers

2026-12-20 · DONE · The roster and contact forms are live. See PRD §§7.4, 7.19 and DEPLOYMENT #163.

## Conversion and enforcement

- **The reviewed conversion was completed and verified on 2026-12-20.** The separately reviewed linked exceptions were specific to that batch. Do not rerun it. Any future conversion requires separate approval. The read-only preview groups records by format only. Even malformed Singapore numbers can fall under `international_shape`, so the `review` count can understate the work. Keep production counts and contact data outside the public repository. Re-run `scripts/preview-contact-phones.sql` read-only before deciding. Validate every populated entry with the pinned parser before either approval. Flag every failure for manual review. Exclude pending claims, linked provisional contacts, stale versions and concurrent edits. Preserve restricted before-images and both versions outside Git. The aggregate report and synthetic rehearsal do not authorise or implement a production batch.
- **Database enforcement shipped in DEPLOYMENT #165.** See the [validation plan](CONTACT_VALIDATION_PLAN.md) for compatibility evidence, fixture setup and rollback order.
- **Rollback and verification.** Rehearse `scripts/rehearse-contact-phones.sql` only on the local seed stack. Its transaction rolls back. The savepoint gives a later edit a different row version so a name-only correction also blocks restoration. Before any real batch, prove rollback on both profiles and provisional contacts. Schema rollback restores the old matching rules and archives column choices in the private schema. Revert dependent apps first.

## Known consequences

Annotated numbers and foreign numbers without an explicit calling code can lose a phone match or a WhatsApp link. Do not infer a destination from the last eight digits. Family contact edits affect all businesses sharing that profile. PayNow remains Singapore-specific.

## Local compatibility findings (2026-12-20)

Initial tests used synthetic contacts. See the validation plan for how the rollout addressed these findings.

- The app parser accepts Singapore service numbers such as `+6518001234567`. The draft trigger and `normalize_phone` only recognise eight national digits for Singapore. The user chose to reject new Singapore service numbers before signup and invitation writes.
- An unchanged malformed phone survives a name edit and an upsert. An older client writing eight local digits to a changed field gets SQLSTATE `23514`. The same rejection occurs through `set_parent_contact` and `add_unclaimed_student`. Current app writers format ordinary numbers before sending them. The tests exercised old payloads directly, without running old clients.
- `merge_students` copies the duplicate's provisional phone when the survivor has none. The final merge in `student_merge.test.sql` fails if the duplicate holds an eight-digit local number seeded before installing the triggers. It succeeds with canonical Singapore and Australian mobile numbers. Preserve uncertain values for manual correction.
- Two test scenarios still need pre-existing legacy data. `referrals.test.sql` proves that two formats identify the same household. `fixtures-contact-details.sql` and `verify-contact-details.mjs` exercise correction of an incomplete phone. Preserve those assertions when changing how the cases are seeded.

## 1. Establish the baseline

Inventory contact reads and writes across both apps, server routes, signup metadata, database triggers and RPCs for parents, trial and provisional contacts, coaches and admins. Record required and optional fields. Exclude PayNow and authentication identifiers. Read live local function definitions with `pg_get_functiondef` and capture privileges and settings before changes.

Prototype the phone picker, Students table and combined drawer for user selection before implementation. Include narrow screens, multiple parents and view-only access.

## 2. Make phone consumers safe first

Use a maintained international parser and common fixtures across both apps. Support legacy Singapore formats where country is unambiguous. Preserve uncertain values for correction.

**⚠ RISK 1 MITIGATION** Update `normalize_phone`, claim matching, `find_roster_duplicates` and `waMessage.toWaNumber` before enabling international writes. Compare complete canonical numbers only. Keep matching decisions in SQL and preserve existing name, DOB, email and claim evidence, review steps and pending locks. Never match by suffix or automatically link a shared number. Generate digits-only invoice and package WhatsApp destinations only for unambiguous valid numbers. Show why a link is unavailable. Test equal suffixes across countries, shared numbers, mismatched names, legacy SG forms, foreign numbers, blanks and malformed inputs. Assert exact destinations without sending messages.

## 3. Capture and store contacts

Provide an accessible searchable flag, country name and calling code picker with Singapore selected initially and local input on the right. Parse international paste without doubling prefixes. Validate against the selected country, store E.164 and display international spacing. Preserve the global parent edit warning and audit.

**⚠ RISK 4 MITIGATION** Validate before account or password changes. In `useAcceptInvite`, check the profile update result and provide recovery after password success. Never report completion on a failed save. Test signup, invite, profile, trial and staff flows including direct writes, older clients and unchanged invalid legacy contacts. Expand compatible readers first, then writers. Enforce canonical shape in SQL on new or changed nonempty values after proving compatibility. Exercise upserts and unrelated edits. Keep existing requiredness and optional clearing rules.

## 4. Convert existing records separately (completed)

**⚠ RISK 3 MITIGATION** Dry-run against representative dirty fixtures and produce a restricted preview counting canonical, clearly convertible, missing and uncertain values. Never infer an ambiguous country or include personal data in public files or logs. Obtain separate explicit user approval for conversion after preview. Preserve protected before-images. Within a transaction recheck original values and versions, skip changed or locked records and reconcile totals. A repeat run must convert zero unchanged records. Rehearse rollback under the new validation rules and prove later edits survive.

## 5. Build Students

**⚠ RISK 2 MITIGATION** Permit every tenant admin with Operations View to see linked parents’ read-only addresses. Verify SQL permissions as actual authenticated roles using two businesses, a shared parent, a non-admin coach, a parent, disabled staff and view/edit admins. Scope new reads to the selected tenant and student using `has_admin_area`. Fetch full addresses only for the drawer. Request only postal data for the optional column. Preserve separate package and edit permissions. Prove unauthorised requests disclose no new data.

**⚠ RISK 5 MITIGATION** Open one drawer from Student or Actions. Fetch all linked parents independently of the filtered `fetchStudents` parent embed. Group each parent’s name, email, phone, address and postal code by ID. Keep provisional contacts distinct. Include personal details, notes, level, skill progress, enrolments, classes, coaches, status and permitted package information alongside existing actions and referrals. Clear stale results on selection, tenant or access changes. Ignore late responses, refresh after saves and distinguish missing data from errors. Test rapid switching, parent search, multiple parents, revoked access and correct action targets.

**⚠ RISK 6 MITIGATION** Default to Student, Level, Parent, Package, Left, Expires, Status, Class, Coach, Actions, Age, Gender and DOB. Allow horizontal scrolling. Keep Student and Actions available. Preserve 55px rows, search and sorting. Show optional Postal code with `+N more` for additional codes. Derive age from DOB using Singapore dates. Show a dash for unknown values. Test birthdays around Singapore midnight and leap days.

Persist allowed column choices per authenticated admin and business with SQL isolation, reset and safe defaults for malformed or unavailable preferences. Test two devices, separate admins, failed saves, keyboard access and `verify-admin-table-geometry`.

## 6. Delivery

Use root `db/…` branches, one migration at a time. Regenerate and check types, verify grants and rehearse rollback. Respect the billing freeze for migrations, lockfiles and affected billing paths. Run focused tests red then green, pgTAP, both app suites and typechecks, and the applicable change drivers under HANDOVER §9. Use synthetic contacts and local services. Update documentation. Obtain release approval separately and use `$deploy` in migration, affected function and app order. Stage any contract separately.

## Release evidence

- [x] Exact matching and WhatsApp destinations are covered by the shared phone cases and app tests in the [validation plan](CONTACT_VALIDATION_PLAN.md).
- [x] `find_roster_duplicates.test.sql` covers coach refusal, cross-business access and student scope for shared parents. See also `student_contacts.test.sql` and `student_merge.test.sql`.
- [x] The reviewed conversion is complete. See the conversion section above for the separate approval and local guarded rollback rehearsal. DEPLOYMENT #164 records the read-only verification.
- [x] Legacy compatibility, failed saves and invitation recovery are covered by the validation plan and DEPLOYMENT #164–165.
- [x] PRD §7.4 describes the roster. The database tests above verify defaults and reloading server preferences. The contact-details driver covers drawer actions. Reloading saved choices is the evidence for persistence across devices.
- [x] DEPLOYMENT #163–165 records the schema, test and driver checks. The billing freeze check passed before release.
