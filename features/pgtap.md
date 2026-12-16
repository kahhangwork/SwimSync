# pgTAP tests

## What it is

The database suite: one `supabase/tests/<name>.test.sql` per rule, each in its own transaction, run by
`supabase test db` against the local stack. Shell probes that need the running API (GoTrue, PostgREST) live in
`supabase/tests/http/*.sh`. What each file covers: `docs/TESTING.md` §5.

## How to reach it

- Directory: `supabase/tests/`. A new file pins the clock as its first statement (copy any pinned header; G1).
- Static checks over the suite: `scripts/check-pgtap-*.sh`, run by `scripts/check-repo-invariants.sh`.

## How to drive it

- All files: `supabase test db`. One: `supabase test db supabase/tests/<name>.test.sql`; read `Result:` and the
  failed test's name.
- To prove a file red, prepend the sabotage DDL to the file's own transaction and run that one file. Many at once:
  `node docs/plans/comment-purge-phase4/pgtapmut.mjs docs/plans/comment-purge-phase4/tests-mutations.mjs [<id,…>]`.

## Gotchas

1. **`Bad plan. You planned N but ran 0` means the fixture died before the first assertion (§7.116).** `service_role`
   bypasses RLS, not CHECK constraints, so a new constraint kills any fixture that builds a state the product
   cannot (a retired class without `deactivated_at` raised `23514`). `supabase test db` hides the cause; read the
   first `ERROR:` from `psql`. pgTAP is not left installed, so open the transaction and create it first, or the
   first error is a missing `plan()`:
   `(echo 'begin; create extension if not exists pgtap;'; cat <file>) | docker exec -i supabase_db_SwimSync psql -U postgres`.
   Build the state the way a user would; never drop the constraint for tests.
2. **A guard that fires correctly on the shared fixture looks like a broken fix (§7.26).** `set_class_terms()` refused
   a test over the seed's paid December payout. Move the test to its own tenant (`class_terms.test.sql`); never
   loosen the guard for a fixture.
3. **A `COUNT(*)` baseline is role-dependent under RLS (§7.59).** A count taken as `postgres` and compared under
   `SET LOCAL ROLE authenticated` fails whatever the code does. Scope both counts to the same rows
   (`WHERE class_id = …`) or take both as the same role.
4. **The seed coach is also the tenant admin, so no coach narrowing shows on seed data (§7.131).**
   `coach_branch OR can_admin_tenant(…)` always passes through the admin arm. Create a non-admin coach in the test.
5. **A suite can be green because it only tests the record the rule cannot reach (§7.153).** A fixture described by
   what it lacks ("never acted", "unreferenced") is blind to rules about history. Add a second persona that differs
   in exactly that one attribute (`adminhistory@`, a005, named as an audit actor).
6. **A `throws_ok` / `lives_ok` pair is poisoned by a unique index under sabotage (§7.117).** If the guarded call
   writes on success, the sabotaged `throws_ok` inserts and the `lives_ok` partner dies on a duplicate key. Give the
   partner its own key (same class, one week later), and record the measured sabotage signature in the header.
7. **pgTAP cannot act as GoTrue's role (§7.295).** `SET SESSION AUTHORIZATION supabase_auth_admin` is refused to
   `postgres`. Logic that branches on `session_user` is tested over HTTP: `supabase/tests/http/signup_trust.sh`.
8. **`name::text` has collation `"C"`, so `results_eq` against a literal `VALUES` raises (§7.341).** Emit
   `proname::text COLLATE "default"` and `ORDER BY` the raw `name` so rows line up with a literal generated in C
   order.
9. **Fixture rows and filters that look like padding are not.** `audit_log_tenant.test.sql` keeps a child in each
   business: one proves the stamp follows the student, the other that the trigger reaches a writer nobody edited.
   `class_shadow_coaches.test.sql` needs two July lessons, because one cannot be both absent and still paid.
   `skill_progress.test.sql`'s second child stays ungraded, or the repoint hits the unique key instead of the rule.
   In `students_audit.test.sql` every subquery filters on a value only its own edit wrote: `created_at` is
   `NOW()`, so all rows in the transaction tie.
10. **Under the pinned clock two calls share one instant, so "the date did not move" passes vacuously.**
    `class_deactivation.test.sql` pressed Retire twice and compared equal stamps. Backdate the stored value before the
    second call. Likewise assert an absence BEFORE the step that cleans it up (`holiday_day_rpc.test.sql` case 11a).
