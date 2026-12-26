BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(2);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

SELECT is(
  (SELECT array_agg(DISTINCT m[1] ORDER BY m[1])
     FROM pg_proc p, regexp_matches(p.prosrc, 'ERRCODE\s*=\s*''([A-Z0-9]{5})''', 'g') m
    WHERE p.oid IN ('private.settle_lesson_credit'::regproc, 'private.settle_absences'::regproc,'private.require_trial_eligibility'::regproc)
       OR p.oid IN (SELECT t.tgfoid FROM pg_trigger t WHERE NOT t.tgisinternal
                      AND t.tgrelid IN ('public.attendance'::regclass, 'public.lesson_sessions'::regclass))),
  ARRAY['AN001', 'AN002', 'CN001', 'CN002', 'PK001', 'PV003', 'PV004', 'TR001', 'TR003', 'TR004'],
  'the attendance guards raise exactly these SQLSTATEs — a new one must be added to ATTENDANCE_GUARD_SQLSTATES in BOTH apps'' lib/attendanceSaveError.ts with its own message, then here (§7.324)');

SELECT * FROM finish();
ROLLBACK;
