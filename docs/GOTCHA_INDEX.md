# Where each §7 gotcha went

Frozen. One row per old gotcha number, so a `§7.N` cited in an applied migration, a test name or a check message still
resolves. Add no rows: a new trap becomes a check (`/update-docs` Step 4). `#n` is an entry in that map's *Gotchas*
section. `obsolete` means the code it warned about is gone. The original text of any entry:
`git show 8d63b428:docs/GOTCHAS.md`. A `PRD §7.N` is the PRD's own section 7, not this list.

| § | Now |
|---|---|
| 7.1 | `supabase/tests/insert_select_visibility.test.sql` |
| 7.2 | `SwimChapterApp/lib/attendancePayload.test.ts` |
| 7.3 | obsolete |
| 7.4 | `SwimChapterApp/package.json` |
| 7.5 | `supabase/functions/generate-invoices/test/billing.test.ts` · `SwimChapterAdmin/lib/billableStatuses.drift.test.ts` · `supabase/tests/billable_statuses.test.sql` |
| 7.6 | `supabase/tests/credit_drawdown.test.sql` |
| 7.7 | `scripts/check-apps-sg-date.sh` · `scripts/check-functions-sg-date.sh` · `scripts/check-clock-getters.sh` |
| 7.8 | obsolete |
| 7.9 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.10 | `features/driver-text.md` #5 |
| 7.11 | `SwimChapterAdmin/package.json` |
| 7.12 | `scripts/check-clock-getters.sh` |
| 7.13 | `supabase/functions/generate-invoices/test/closedSpans.test.ts` |
| 7.14 | `supabase/functions/generate-invoices/test/dates.test.ts` |
| 7.15 | `.github/workflows/ci.yml` |
| 7.16 | `supabase/tests/constraints.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.17 | `supabase/functions/generate-invoices/test/seal.test.ts` |
| 7.18 | `supabase/functions/generate-invoices/test/completeness.test.ts` · `SwimChapterAdmin/lib/classCoverage.test.ts` · `SwimChapterAdmin/lib/attendanceCompleteness.drift.test.ts` |
| 7.19 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.20 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.21 | `supabase/tests/function_bodies_resolve.test.sql` |
| 7.22 | `SwimChapterAdmin/app/(admin)/wages/domain/useRateEditor.test.ts` |
| 7.23 | `scripts/watch-deploy.sh` |
| 7.24 | `SwimChapterAdmin/package.json` |
| 7.25 | `SwimChapterAdmin/lib/libImports.drift.test.ts` · `scripts/check-script-traps.sh` |
| 7.26 | `features/pgtap.md` #2 |
| 7.27 | `.claude/hooks/require-deploy-skill.sh` |
| 7.28 | `scripts/check-db-any.sh` |
| 7.29 | `SwimChapterApp/package.json` |
| 7.30 | `features/deploy.md` #1 |
| 7.31 | `scripts/watch-deploy.sh` |
| 7.32 | `supabase/functions/generate-invoices/test/guards.test.ts` |
| 7.33 | `supabase/functions/generate-invoices/test/fixtureGuard.test.ts` · `scripts/check-test-dates.sh` |
| 7.34 | `.claude/skills/run-ui-playwright/drivers/verify-invoice-controls.mjs` |
| 7.35 | `supabase/tests/function_grants.test.sql` |
| 7.36 | `SwimChapterAdmin/components/Table.test.tsx` |
| 7.37 | `features/migrations.md` #4 |
| 7.38 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.39 | `supabase/tests/function_grants.test.sql` |
| 7.40 | obsolete |
| 7.41 | `scripts/check-tooling-traps.sh` |
| 7.42 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.43 | `supabase/tests/advance_cancel_lesson.test.sql` |
| 7.44 | `scripts/db-reset.sh` · `.claude/hooks/block-shell-traps.sh` |
| 7.45 | `supabase/functions/generate-invoices/test/trials.test.ts` |
| 7.46 | `supabase/tests/student_merge.test.sql` |
| 7.47 | `supabase/tests/table_grants.test.sql` |
| 7.48 | `features/rls.md` #1 |
| 7.49 | `features/deploy.md` #2 |
| 7.50 | obsolete |
| 7.51 | `scripts/watch-deploy.sh` |
| 7.52 | `SwimChapterAdmin/app/(admin)/classes/domain/classesQueryShape.test.ts` · `SwimChapterAdmin/app/(admin)/classes/domain/useRoster.test.tsx` |
| 7.53 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.54 | `SwimChapterAdmin/components/Table.test.tsx` |
| 7.55 | `features/worktrees.md` #1 |
| 7.56 | `features/local-stack.md` #1 |
| 7.57 | `supabase/tests/attendance_window.test.sql` |
| 7.58 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.59 | `features/pgtap.md` #3 |
| 7.60 | `.claude/hooks/require-deploy-skill.sh` |
| 7.61 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.62 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.63 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.64 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` · `SwimChapterAdmin/app/(admin)/lessons/[classId]/[date]/page.test.tsx` |
| 7.65 | `SwimChapterApp/features/mark-attendance/MarkAttendanceScreen.test.tsx` · `SwimChapterApp/features/mark-attendance/domain/exitHref.test.ts` |
| 7.66 | `SwimChapterApp/lib/attendanceRoster.test.ts` |
| 7.67 | `SwimChapterApp/lib/attendancePayload.test.ts` |
| 7.68 | `SwimChapterAdmin/lib/attendanceCompleteness.test.ts` · `SwimChapterApp/lib/attendanceCompleteness.test.ts` |
| 7.69 | `SwimChapterAdmin/lib/studentCounts.test.ts` |
| 7.70 | `SwimChapterAdmin/app/(admin)/dashboard/dao/dashboard.repo.test.ts` · `supabase/tests/platform_overview.test.sql` |
| 7.71 | `features/drivers.md` #10 |
| 7.72 | `scripts/watch-deploy.sh` |
| 7.73 | `.claude/skills/run-ui-playwright/drivers/check-fixture-limit.sh` |
| 7.74 | `features/drivers.md` #5 |
| 7.75 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.76 | `SwimChapterAdmin/package.json` · `scripts/check-db-any.sh` |
| 7.77 | `supabase/tests/admin_sees_member_parent.test.sql` · `supabase/tests/package_references.test.sql` |
| 7.78 | `supabase/tests/payment_collection.test.sql` · `supabase/tests/package_references.test.sql` |
| 7.79 | `scripts/check-script-traps.sh` |
| 7.80 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.81 | `features/local-stack.md` #2 |
| 7.82 | `supabase/tests/function_grants.test.sql` |
| 7.83 | obsolete |
| 7.84 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` · `.github/workflows/ui-drivers.yml` |
| 7.85 | `supabase/tests/table_grants.test.sql` · `supabase/tests/function_grants.test.sql` |
| 7.86 | `supabase/tests/stranger_isolation.test.sql` · `supabase/tests/tenant_suspension.test.sql` |
| 7.87 | `supabase/tests/table_grants.test.sql` |
| 7.88 | `supabase/tests/constraints.test.sql` |
| 7.89 | `supabase/tests/table_grants.test.sql` |
| 7.90 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.91 | `SwimChapterAdmin/components/RequiresTenant.test.tsx` |
| 7.92 | `features/shell.md` #1 |
| 7.93 | `features/deploy.md` #3 |
| 7.94 | `scripts/check-migration-clock.sh` |
| 7.95 | `scripts/check-apps-sg-date.sh` · `SwimChapterApp/lib/scheduleWeek.test.ts` |
| 7.96 | `SwimChapterApp/features/schedule/domain/useScheduleSections.test.ts` |
| 7.97 | `SwimChapterApp/features/schedule/domain/useScheduleLoad.test.ts` |
| 7.98 | `features/driver-text.md` #5 |
| 7.99 | obsolete |
| 7.100 | `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh` · `features/testing.md` #3 |
| 7.101 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.102 | `.claude/skills/run-ui-playwright/drivers/check-teardowns.sh` |
| 7.103 | `features/driver-fixtures.md` #5 |
| 7.104 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.105 | `features/testing.md` #1 |
| 7.106 | `.github/workflows/ci.yml` |
| 7.107 | `.claude/skills/run-ui-playwright/drivers/lib.mjs` |
| 7.108 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.109 | `supabase/tests/class_deactivation.test.sql` |
| 7.110 | obsolete |
| 7.111 | `supabase/functions/generate-invoices/test/classDeactivation.test.ts` · `scripts/check-test-traps.sh` |
| 7.112 | `supabase/tests/class_shadow_coaches.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.113 | `features/driver-fixtures.md` #1 |
| 7.114 | obsolete |
| 7.115 | obsolete |
| 7.116 | `features/pgtap.md` #1 |
| 7.117 | `features/pgtap.md` #6 |
| 7.118 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.119 | `.claude/skills/update-docs/SKILL.md` |
| 7.120 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.121 | `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh` |
| 7.122 | `features/drivers.md` #2 |
| 7.123 | `features/deploy.md` #4 |
| 7.124 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.125 | `supabase/tests/class_weekday_lock.test.sql` · `supabase/tests/recurring_gotchas.test.sql` |
| 7.126 | `supabase/tests/multi_class.test.sql` |
| 7.127 | `features/driver-fixtures.md` #4 |
| 7.128 | obsolete |
| 7.129 | `supabase/tests/session_coach_roster.test.sql` |
| 7.130 | `supabase/tests/coach_wages.test.sql` |
| 7.131 | `features/pgtap.md` #4 |
| 7.132 | `features/driver-fixtures.md` #2 |
| 7.133 | `SwimChapterAdmin/app/(admin)/substitutes/domain/useSubstitutes.test.ts` |
| 7.134 | `features/rls.md` #2 |
| 7.135 | `features/worktrees.md` #5 |
| 7.136 | `features/worktrees.md` #2 |
| 7.137 | `features/triggers.md` #1 |
| 7.138 | `SwimChapterApp/lib/coachRoster.test.ts` |
| 7.139 | `features/testing.md` #6 |
| 7.140 | `features/testing.md` #7 |
| 7.141 | obsolete |
| 7.142 | `features/shell.md` #5 |
| 7.143 | `supabase/tests/class_shadow_coaches.test.sql` |
| 7.144 | `supabase/tests/class_shadow_coaches.test.sql` |
| 7.145 | `supabase/tests/function_bodies_resolve.test.sql` |
| 7.146 | `SwimChapterApp/lib/coachRoster.test.ts` |
| 7.147 | `supabase/tests/class_shadow_coaches.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.148 | `supabase/tests/tenant_suspension.test.sql` |
| 7.149 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.150 | `scripts/check-migration-drop-fn.sh` · `supabase/tests/function_grants.test.sql` |
| 7.151 | `supabase/tests/coach_disable.test.sql` · `supabase/tests/tenant_suspension.test.sql` |
| 7.152 | `SwimChapterAdmin/lib/moneyAxis.drift.test.ts` · `SwimChapterAdmin/lib/whoTaught.drift.test.ts` |
| 7.153 | `features/pgtap.md` #5 |
| 7.154 | `supabase/tests/rename_student.test.sql` |
| 7.155 | `supabase/functions/generate-invoices/test/emailRetry.test.ts` |
| 7.156 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.157 | `supabase/tests/lesson_packages.test.sql` |
| 7.158 | `supabase/tests/package_offers.test.sql` |
| 7.159 | `supabase/tests/package_offers.test.sql` |
| 7.160 | `supabase/tests/package_references.test.sql` · `supabase/tests/recurring_gotchas.test.sql` |
| 7.161 | `supabase/tests/student_package_coverage.test.sql` |
| 7.162 | `supabase/tests/package_offers.test.sql` |
| 7.163 | `.claude/skills/run-ui-playwright/drivers/check-fixture-ids.sh` |
| 7.164 | `supabase/tests/referrals.test.sql` |
| 7.165 | `supabase/tests/single_child_packages.test.sql` |
| 7.166 | `supabase/functions/public-package/core.test.ts` · `SwimChapterApp/features/public-package/ui/OfferCard.test.tsx` · `SwimChapterApp/features/paynow/dao/paynow.repo.test.ts` |
| 7.167 | `supabase/tests/referrals.test.sql` |
| 7.168 | `scripts/check-migration-drop-fn.sh` |
| 7.169 | `features/rls.md` #3 |
| 7.170 | `supabase/functions/generate-invoices/test/emailRetry.test.ts` |
| 7.171 | `features/billing.md` #3 |
| 7.172 | `supabase/functions/credit-note-emails/test/core.test.ts` · `SwimChapterAdmin/lib/rpcDiscardedError.drift.test.ts` |
| 7.173 | `SwimChapterAdmin/app/(admin)/credit-notes/domain/creditNoteEmailState.test.ts` · `supabase/tests/roles_permissions.test.sql` |
| 7.174 | `supabase/functions/generate-invoices/test/billing.test.ts` · `scripts/check-test-traps.sh` |
| 7.175 | `features/billing.md` #4 |
| 7.176 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.177 | `supabase/tests/coach_disable.test.sql` · `scripts/check-test-dates.sh` · `features/driver-fixtures.md` #6 |
| 7.178 | `.claude/skills/run-ui-playwright/drivers/verify-platform-admin-scope.mjs` |
| 7.179 | `SwimChapterAdmin/lib/csv.test.ts` |
| 7.180 | `SwimChapterAdmin/app/(admin)/trials/domain/useTrialsConvert.test.ts` |
| 7.181 | `SwimChapterAdmin/lib/tailwind.drift.test.ts` |
| 7.182 | `features/local-stack.md` #6 |
| 7.183 | `SwimChapterAdmin/lib/adminNav.test.ts` |
| 7.184 | `features/migrations.md` #1 |
| 7.185 | `scripts/check-migration-drop-column.sh` |
| 7.186 | `SwimChapterAdmin/lib/attendanceSaveError.test.ts` · `SwimChapterApp/lib/attendanceSaveError.test.ts` · `features/triggers.md` #5 |
| 7.187 | `features/deploy.md` #5 |
| 7.188 | `features/triggers.md` #5 |
| 7.189 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.190 | `supabase/tests/student_package_coverage.test.sql` |
| 7.191 | `SwimChapterAdmin/lib/tailwind.drift.test.ts` |
| 7.192 | `supabase/tests/admin_marks_attendance.test.sql` · `supabase/tests/audit_log_tenant.test.sql` |
| 7.193 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` · `SwimChapterAdmin/lib/designTokens.drift.test.ts` · `SwimChapterApp/lib/designTokens.drift.test.ts` |
| 7.194 | `scripts/check-test-dates.sh` · `supabase/tests/coach_disable.test.sql` |
| 7.195 | `scripts/check-migration-clock.sh` · `features/testing.md` #1 |
| 7.196 | `features/driver-fixtures.md` #1 |
| 7.197 | `supabase/tests/session_coach_roster.test.sql` |
| 7.198 | `supabase/tests/class_capacity_lock.test.sql` · `supabase/tests/booking_retire_race.test.sql` |
| 7.199 | `supabase/tests/class_retirement_guard.test.sql` |
| 7.200 | `supabase/tests/booking_retire_race.test.sql` |
| 7.201 | `supabase/tests/enrolment_retire_race.test.sql` |
| 7.202 | `supabase/tests/class_capacity_limit.test.sql` |
| 7.203 | `supabase/functions/generate-invoices/test/cancelledLessons.test.ts` |
| 7.204 | `supabase/tests/advance_cancel_lesson.test.sql` |
| 7.205 | `supabase/tests/cancel_package_extension.test.sql` |
| 7.206 | `supabase/tests/partial_payment.test.sql` |
| 7.207 | `supabase/tests/partial_payment_followups.test.sql` |
| 7.208 | `supabase/tests/constraints.test.sql` · `BACKLOG.md` |
| 7.209 | `supabase/tests/partial_payment_followups.test.sql` |
| 7.210 | `.claude/hooks/block-shell-traps.sh` · `features/deploy.md` #7 |
| 7.211 | `supabase/tests/function_bodies_resolve.test.sql` |
| 7.212 | `supabase/tests/locations.test.sql` |
| 7.213 | obsolete |
| 7.214 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.215 | `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh` |
| 7.216 | `SwimChapterAdmin/lib/embedFilter.drift.test.ts` |
| 7.217 | `supabase/tests/http/or_value_probe.sh` |
| 7.218 | `supabase/tests/reassign_student_tenant.test.sql` |
| 7.219 | `features/billing.md` #2 |
| 7.220 | `supabase/tests/skill_progress.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.221 | `SwimChapterAdmin/components/AssessmentGrid.test.tsx` |
| 7.222 | obsolete |
| 7.223 | `features/driver-text.md` #1 |
| 7.224 | `.claude/skills/run-ui-playwright/drivers/check-fixture-ids.sh` |
| 7.225 | `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh` |
| 7.226 | `.claude/skills/run-ui-playwright/drivers/verify-bulk-setall.mjs` · `features/driver-fixtures.md` #6 |
| 7.227 | `scripts/check-apps-sg-date.sh` · `SwimChapterAdmin/lib/assessment.test.ts` |
| 7.228 | `.claude/skills/run-ui-playwright/drivers/check-click-sleep.sh` · `features/driver-text.md` #7 |
| 7.229 | `SwimChapterAdmin/lib/lessonDates.test.ts` · `SwimChapterApp/lib/lessonDates.test.ts` |
| 7.230 | `SwimChapterAdmin/lib/sgDisplay.drift.test.ts` · `SwimChapterApp/lib/sgDisplay.drift.test.ts` |
| 7.231 | `features/testing.md` #2 |
| 7.232 | `SwimChapterAdmin/lib/authEmailConfig.drift.test.ts` |
| 7.233 | `SwimChapterAdmin/lib/sgDisplay.drift.test.ts` · `SwimChapterApp/lib/sgDisplay.drift.test.ts` |
| 7.234 | `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh` |
| 7.235 | `SwimChapterAdmin/lib/tierBoundaries.drift.test.ts` · `SwimChapterApp/lib/tierBoundaries.drift.test.ts` |
| 7.236 | `.claude/skills/run-ui-playwright/drivers/check-driver-ports.sh` · `scripts/check-driver-routes.sh` |
| 7.237 | `features/drivers.md` #6 |
| 7.238 | `features/local-stack.md` #3 |
| 7.239 | `features/local-stack.md` #9 |
| 7.240 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.241 | `SwimChapterAdmin/lib/sgDisplay.drift.test.ts` · `SwimChapterApp/lib/sgDisplay.drift.test.ts` |
| 7.242 | `.claude/hooks/block-shell-traps.sh` |
| 7.243 | `scripts/check-comment-ratchet.sh` |
| 7.244 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.245 | `features/testing.md` #8 |
| 7.246 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.247 | `SwimChapterAdmin/lib/tierBoundaries.drift.test.ts` · `SwimChapterApp/lib/tierBoundaries.drift.test.ts` |
| 7.248 | `SwimChapterAdmin/components/Table.test.tsx` · `scripts/check-test-traps.sh` |
| 7.249 | `SwimChapterAdmin/lib/adminMarkup.drift.test.ts` |
| 7.250 | `SwimChapterAdmin/lib/libImports.drift.test.ts` · `SwimChapterAdmin/lib/statusTone.test.ts` |
| 7.251 | `scripts/check-script-traps.sh` |
| 7.252 | obsolete |
| 7.253 | `features/local-stack.md` #4 |
| 7.254 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` · `SwimChapterApp/lib/landing.test.ts` |
| 7.255 | `supabase/tests/billing_runs.test.sql` |
| 7.256 | obsolete |
| 7.257 | `supabase/functions/generate-invoices/types.ts` |
| 7.258 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.259 | `SwimChapterAdmin/app/(admin)/invoices/ui/BillingMonthsCard.test.tsx` |
| 7.260 | `supabase/tests/advance_cancel_lesson.test.sql` · `scripts/check-pgtap-clock.sh` |
| 7.261 | `.claude/hooks/block-shell-traps.sh` · `.claude/hooks/test-block-shell-traps.sh` · `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.262 | `scripts/check-script-traps.sh` |
| 7.263 | `.claude/skills/run-ui-playwright/drivers/selftest-lib.mjs` |
| 7.264 | `SwimChapterApp/features/public-invoice/dao/publicFetch.headers.test.ts` |
| 7.265 | `supabase/functions/generate-invoices/test/guards.test.ts` |
| 7.266 | `supabase/functions/generate-invoices/test/email.test.ts` |
| 7.267 | `features/drivers.md` #8 |
| 7.268 | `features/drivers.md` #3 |
| 7.269 | `features/worktrees.md` #6 |
| 7.270 | `SwimChapterApp/features/mark-attendance/domain/useAttendanceLoad.test.ts` |
| 7.271 | `scripts/watch-deploy.sh` |
| 7.272 | `supabase/tests/tenant_isolation.test.sql` · `scripts/check-pgtap-traps.sh` · `supabase/tests/makeup_bookings.test.sql` |
| 7.273 | `features/drivers.md` #9 |
| 7.274 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.275 | `SwimChapterApp/lib/darkMode.drift.test.ts` |
| 7.276 | `scripts/check-script-traps.sh` |
| 7.277 | `.claude/skills/run-ui-playwright/drivers/simulate-date.sh` |
| 7.278 | `features/worktrees.md` #7 |
| 7.279 | `.claude/skills/run-ui-playwright/drivers/selftest-lib.mjs` |
| 7.280 | `.claude/skills/run-ui-playwright/drivers/check-fixture-ids.sh` |
| 7.281 | `features/driver-fixtures.md` #3 |
| 7.282 | `.claude/skills/run-ui-playwright/drivers/selftest-lib.mjs` |
| 7.283 | `scripts/check-tooling-traps.sh` |
| 7.284 | `supabase/tests/payment_collection.test.sql` |
| 7.285 | `SwimChapterAdmin/components/StatusBadge.test.tsx` · `SwimChapterApp/components/StatusBadge.test.tsx` · `scripts/check-test-traps.sh` |
| 7.286 | `features/testing.md` #4 |
| 7.287 | `supabase/tests/roles_money.test.sql` · `supabase/tests/roles_permissions.test.sql` |
| 7.288 | `supabase/tests/roles_admins.test.sql` |
| 7.289 | `supabase/tests/http/signup_trust.sh` · `.github/workflows/ci.yml` |
| 7.290 | `features/triggers.md` #2 |
| 7.291 | `SwimChapterAdmin/lib/adminMarkup.drift.test.ts` |
| 7.292 | `supabase/tests/table_grants.test.sql` |
| 7.293 | `SwimChapterAdmin/app/api/ownerTargetGate.test.ts` |
| 7.294 | `supabase/tests/audit_log_tenant.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.295 | `features/pgtap.md` #7 |
| 7.296 | `supabase/functions/generate-invoices/test/emailClaim.test.ts` |
| 7.297 | `supabase/tests/audit_log_tenant.test.sql` |
| 7.298 | `supabase/tests/accounting_package_revenue.test.sql` |
| 7.299 | obsolete |
| 7.300 | `features/triggers.md` #3 |
| 7.301 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.302 | `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh` · `scripts/check-sept.sh` · `supabase/tests/sg_date_label.test.sql` |
| 7.303 | `supabase/tests/trial_onboarding.test.sql` · `scripts/check-test-dates.sh` |
| 7.304 | `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.305 | `supabase/tests/trial_onboarding.test.sql` · `scripts/check-test-dates.sh` |
| 7.306 | `features/shell.md` #2 |
| 7.307 | `features/worktrees.md` #7 |
| 7.308 | `scripts/check-migration-clock.sh` |
| 7.309 | `scripts/check-apps-sg-date.sh` · `.claude/skills/run-ui-playwright/drivers/check-fixture-ids.sh` · `.claude/skills/run-ui-playwright/drivers/check-teardowns.sh` |
| 7.310 | `scripts/check-sg-tz-assert.sh` · `scripts/check-test-dates.sh` |
| 7.311 | `.claude/hooks/block-shell-traps.sh` · `.claude/hooks/test-block-shell-traps.sh` |
| 7.312 | `SwimChapterApp/features/mark-attendance/domain/useMarking.test.ts` · `scripts/check-test-traps.sh` |
| 7.313 | `SwimChapterApp/lib/attendanceClock.drift.test.ts` |
| 7.314 | `SwimChapterApp/features/parent-home/dao/parentHome.repo.test.ts` · `SwimChapterApp/features/child-profile/dao/childProfile.repo.test.ts` |
| 7.315 | `SwimChapterAdmin/lib/testTimezone.drift.test.ts` · `SwimChapterApp/lib/testTimezone.drift.test.ts` |
| 7.316 | `features/worktrees.md` #3 |
| 7.317 | `SwimChapterApp/features/mark-attendance/domain/useMarking.test.ts` · `scripts/check-test-traps.sh` |
| 7.318 | `SwimChapterAdmin/lib/whoTaught.drift.test.ts` |
| 7.319 | `supabase/tests/markable_floor.test.sql` |
| 7.320 | `SwimChapterAdmin/components/Table.test.tsx` · `scripts/check-test-traps.sh` |
| 7.321 | `scripts/mutate.sh` |
| 7.322 | `.claude/skills/run-ui-playwright/drivers/check-sidebar-reads.sh` |
| 7.323 | `supabase/tests/package_draw_at_marking.test.sql` |
| 7.324 | `supabase/tests/attendance_guard_sqlstates.test.sql` |
| 7.325 | `supabase/functions/generate-invoices/test/wave6.test.ts` |
| 7.326 | `features/billing.md` #1 |
| 7.327 | `supabase/tests/student_merge.test.sql` |
| 7.328 | `supabase/tests/package_draw_at_marking.test.sql` · `supabase/tests/recurring_gotchas.test.sql` |
| 7.329 | `scripts/mutate.sh` |
| 7.330 | `features/testing.md` #3 |
| 7.331 | `SwimChapterAdmin/lib/setStateUpdaters.drift.test.ts` · `SwimChapterApp/features/billing/domain/usePackageUsage.test.ts` |
| 7.332 | `features/local-stack.md` #5 |
| 7.333 | `supabase/tests/http/app_clock_locks.sh` |
| 7.334 | `supabase/tests/app_clock.test.sql` |
| 7.335 | `supabase/tests/function_bodies_resolve.test.sql` |
| 7.336 | `features/migrations.md` #2 |
| 7.337 | `supabase/tests/package_draw_at_marking.test.sql` · `scripts/check-pgtap-clock.sh` · `supabase/tests/app_clock_edges.test.sql` |
| 7.338 | `supabase/tests/attendance_window.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.339 | `scripts/check-grep-q-pipefail.sh` |
| 7.340 | `.claude/hooks/block-shell-traps.sh` |
| 7.341 | `features/pgtap.md` #8 |
| 7.342 | `supabase/tests/app_clock.test.sql` |
| 7.343 | `.claude/hooks/block-shell-traps.sh` |
| 7.344 | `supabase/tests/coach_past_pupils.test.sql` · `features/rls.md` #5 |
| 7.345 | `features/migrations.md` #3 |
| 7.346 | `scripts/check-db-overrides.sh` |
| 7.347 | `scripts/check-db-types.sh` |
| 7.348 | `scripts/check-runtime-identical.sh` |
| 7.349 | `supabase/tests/http/app_rpc_grants.sh` · `supabase/tests/function_grants.test.sql` |
| 7.350 | `scripts/check-db-types.sh` |
| 7.351 | `features/worktrees.md` #4 |
| 7.352 | `features/local-stack.md` #6 |
| 7.353 | `.claude/hooks/block-shell-traps.sh` |
| 7.354 | `scripts/check-migration-clock.sh` |
| 7.355 | `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh` |
| 7.356 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.357 | `supabase/functions/generate-invoices/test/clock.test.ts` |
| 7.358 | `supabase/tests/http/script_sql_real.sh` · `scripts/check-db-overrides.sh` · `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` |
| 7.359 | `features/shell.md` #3 |
| 7.360 | `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh` |
| 7.361 | `supabase/tests/single_child_packages.test.sql` |
| 7.362 | `features/driver-text.md` #2 |
| 7.363 | `scripts/check-visual-only.sh` |
| 7.364 | `SwimChapterAdmin/lib/classColours.test.ts` |
| 7.365 | `.claude/skills/run-ui-playwright/drivers/selftest-lib.mjs` |
| 7.366 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.367 | `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.368 | `SwimChapterApp/lib/geistCss.test.ts` · `features/local-stack.md` #10 |
| 7.369 | obsolete |
| 7.370 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.371 | `features/local-stack.md` #7 |
| 7.372 | `SwimChapterAdmin/lib/utils.test.ts` |
| 7.373 | `SwimChapterApp/features/mark-attendance/domain/useMarking.test.ts` · `scripts/check-test-traps.sh` |
| 7.374 | `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.375 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.376 | `SwimChapterAdmin/components/ui/RowMenu.test.tsx` |
| 7.377 | `features/testing.md` #5 |
| 7.378 | `SwimChapterApp/lib/ariaState.drift.test.ts` |
| 7.379 | `features/testing.md` #9 |
| 7.380 | `SwimChapterAdmin/lib/weekdayOrder.drift.test.ts` |
| 7.381 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.382 | `.claude/skills/run-ui-playwright/drivers/selftest-lib.mjs` · `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh` |
| 7.383 | `SwimChapterApp/features/public-package/ui/Footer.test.tsx` · `SwimChapterApp/lib/rnWebScreens.drift.test.ts` |
| 7.384 | `.claude/hooks/block-shell-traps.sh` |
| 7.385 | `scripts/check-tooling-traps.sh` |
| 7.386 | `supabase/tests/recurring_gotchas.test.sql` |
| 7.387 | `features/local-stack.md` #8 |
| 7.388 | `features/driver-text.md` #3 |
| 7.389 | `scripts/check-tooling-traps.sh` |
| 7.390 | `SwimChapterApp/features/coach-settings/domain/useCoachSettings.test.ts` |
| 7.391 | `supabase/functions/generate-invoices/test/speed.test.ts` |
| 7.392 | `features/deploy.md` #6 |
| 7.393 | `scripts/check-db-any.sh` · `scripts/check-script-traps.sh` |
| 7.394 | `features/shell.md` #4 |
| 7.395 | `supabase/functions/generate-invoices/bench/compare.py` |
| 7.396 | `supabase/tests/app_clock.test.sql` |
| 7.397 | `.claude/skills/run-ui-playwright/drivers/check-driver-locators.sh` |
| 7.398 | `scripts/watch-deploy.sh` |
| 7.399 | `SwimChapterAdmin/lib/adminMarkup.drift.test.ts` |
| 7.400 | `features/driver-text.md` #4 |
| 7.401 | `SwimChapterAdmin/app/(admin)/packages/ui/PendingPanel.test.tsx` · `scripts/check-test-traps.sh` |
| 7.402 | `supabase/tests/carried_over_referral_block.test.sql` |
| 7.403 | `supabase/tests/void_credit_note.test.sql` · `scripts/check-pgtap-traps.sh` |
| 7.404 | `.claude/hooks/block-shell-traps.sh` |
| 7.405 | `scripts/check-tooling-traps.sh` · `.claude/hooks/require-deploy-skill.sh` |
| 7.406 | `.claude/hooks/block-shell-traps.sh` · `.claude/hooks/require-deploy-skill.sh` |
| 7.407 | `scripts/check-tooling-traps.sh` |
| 7.408 | `scripts/check-tooling-traps.sh` · `supabase/functions/_shared/cors.test.ts` |
| 7.409 | `.claude/hooks/require-deploy-skill.sh` |
| 7.410 | obsolete |
| 7.411 | `scripts/check-repo-invariants.sh` |
| 7.412 | `supabase/functions/generate-invoices/test/seal.test.ts` · `supabase/functions/generate-invoices/test/fixtureGuard.test.ts` |
| 7.413 | `supabase/tests/enrolment_end_date_check.test.sql` |
| 7.414 | `supabase/functions/generate-invoices/test/closedSpans.test.ts` |
| 7.415 | `supabase/functions/generate-invoices/test/orderingGuard.test.ts` |
| 7.416 | `.claude/hooks/block-shell-traps.sh` |
| 7.417 | `.claude/skills/run-ui-playwright/drivers/verify-app-auth.mjs` |
| 7.418 | `features/worktrees.md` #7 |
