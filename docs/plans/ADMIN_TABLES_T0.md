# Wave 16 · T0 table inventory and Students query contract

Baseline `6b817302`. [Execution order and gates](ADMIN_WAVES_16_19_PLAN.md). Contract `34443cae` and migrations `20261220000500` and `20261220000600` are live. v1.1.0 covers Students, Credit Notes, Invoices and Attendance, the Credit Notes layout and H. T2 rollout and the remaining T3 checks continue. The inventory records the pre-rollout behaviour.

## Wave 16 checkpoint · 2026-12-21

The scan still finds 35 consumers. Four are live in v1.1.0. The other 31 are implemented locally. The table below describes each original surface.

| State | Consumers |
|---|---|
| Live | Students, Credit Notes, Invoices, Attendance |
| Local | Parents, Unassigned, Classes, Coaches, Levels, Locations, Holidays, Substitutes, History, lesson AttendancePanel, Admins, RoleGrid, all three Wages tables, all three Referrals tables, all four Platform tables, Trials upcoming and prices, Make-ups upcoming, Packages catalogue, Awaiting confirmation, Who holds one, BacklogDrawModal, ClassChecklist, AssessmentGrid |

Lesson attendance uses the complete editable roster for its counts, draft, holiday confirmation and save. Student IDs tie-break sorting. Filters and sorting use saved marks so editing a status leaves the student in place.

Substitutes generates one lesson per date in a selected calendar month, including off-pattern dates. At most 31 rows exist, so the full month is one page. Search, choices and sorting operate on that complete set. Class and coach pickers read in ordered batches.

Local Packages work covers active defaults, 1280px actions and full details. The purchase query keeps pending rows ahead of superseded rows. Parent sorting puts active purchases first within ties, then newest requests. Other held sorts break ties by purchase ID.

BacklogDrawModal uses lesson session and student IDs. The database enforces uniqueness per session and student. The 2026-12-21 decision keeps date and student priority, then uses the lesson session’s stored start time and ID. Filtering the preview must leave the whole-purchase action and its totals intact.

Admins combines tenant-scoped profiles, coach flags, caller-visible roles and Auth status in a single authorised response. Because sign-in status comes from Auth, the table filters and sorts the complete response before displaying a page.

RoleGrid keeps all eight permission areas in one draft. The roles list pages complete role cards and retains full holder counts. Grid filters and sort order use the starting permissions.

Wages resolves complete rates, payouts and lesson groups before filtering and displaying pages. Payout totals and payment actions keep their whole-payout scope.

Referrals uses the complete family list for names and manual grants. The three lists page after name resolution and reward expiry calculation. The count covers all referrals.

Platform keeps required server search terms for student moves and family status. The complete result is enriched with business names, children and coverage. Family rows use the parent and tenant IDs. The business and stranded lists page their full RPC results.

Trials and Make-ups use complete booking and attendance reads. Past bookings needing marks stay separate. Prices retain effective dates. Make-up expiry checks are advisory.

Assessment preserves today-first ordering and whole-class totals. Each level pages by child and filters saved grades by skill. Single-child grading shares the complete reads and needs no navigation. A pending stroke survives page changes and blocks promotion until saved.

## T3 reconciliation

All 35 production consumers are accounted for. Sixteen page in SQL (Students, Parents,
Unassigned, Classes, Coaches, Levels, Locations, Holidays, History, Attendance, Credit Notes,
Invoices and four Packages tables). Seventeen filter and sort complete authorised reads
before slicing (lesson attendance, Admins, three Wages, three Referrals, four Platform,
two Trials, Make-ups and two Assessment tables). Substitutes and RoleGrid have fixed bounds.
Attendance, Credit Notes and Invoices export all matches with revision, count and identity checks.
Packages View keeps details and filters while write actions require Edit.

## Current tables

Search production TSX in SwimSyncAdmin for `<(Table|table)\b`, excluding the wrapper in components/Table.tsx. There are 35 consumers including five native tables. Paths below start at app/(admin), normally under each route's ui directory. Recheck at T3 including any new grid renderers. Treat editable matrices and transaction previews as whole units until their save semantics are proven across pages.

Scope follows lib/adminNav.ts. Default is tenant Operations, with other areas named below. View permits reads, Edit applies to mutations subject to each action's own checks. These are route scopes, not proof of SQL access. Unless specified, the API ceiling is 1,000 per list request, there is no CSV export or extra summary, and interactive sorts are local ascending by the first named field. Counts of loaded rows can be truncated. IDs are scoped to the authorised tenant unless platform-wide.

| Surface | Source and row identity | Display order and other sorts | Filters, limits, totals and exports |
|---|---|---|---|
| students/StudentTable | students.id with parent links, enrolments, levels, attendance, postal codes and package coverage | First class weekday/time/name, student, age, gender, DOB, level, parent, status, coach | Name or parent search then explicit 1,000 by name. Active default, inactive/all/assigned/unassigned, low and unclaimed locally. Global active/inactive counts, searched active unclaimed and shown count. Packages permission for coverage |
| parents/ParentsTable | parent_tenants by tenant + parent, parent_students, live balances | Name, email, phone, active first, active child count | Name/email, show inactive. Count before search within status |
| unassigned/UnassignedTable | students.id minus upcoming uncancelled trial bookings | Student, parent | Active unassigned, student/parent search. Count before search |
| classes/ClassTable | classes.id with coach, location, category, enrolments | Start time, title, coach, Monday-first day, location, numeric rate and enrolment count (both initially descending) | Explicit 1,000 by day/time. Title/coach, location, retired. Active/retired totals before narrowing |
| coaches/CoachesTable | coaches.id with profile and active classes | Name, email, phone, class count | Loaded coach count |
| levels/LevelsTable | tenant_levels.id with skills and students | Order, label, skill and active student counts | Loaded levels and per-level counts |
| locations/LocationsTable | locations.id with classes | Order, name, address, active class count | Loaded locations and per-location class counts |
| holidays/HolidaysTable | tenant_public_holidays.id | Date, name | Loaded holidays, voided attendance by date. CSV import only |
| substitutes/SubstitutesTable | Generated class + date with lesson_sessions and session_coaches | Lesson schedule, fixed | Selected class and month |
| history/HistoryTable | audit_log.id with actor | Created newest first, fixed | Entity and SGT dates, explicit 1,000 |
| attendance/AttendanceTable | attendance.id with sessions, classes, students and coaches | Session date descending, student, class, main coach, status label | Dates/student then newest 1,000, class/coach/status locally. Cap warning, CSV |
| lessons/[classId]/[date]/AttendancePanel | Roster by class/date/student_id from enrolments, trials, make-ups and marks | Name, fixed | One lesson, enrolled and guest counts |
| credit-notes/CreditNotesTable | Billing · credit_notes.id | Created descending, reference, student, parent, amount, reason, linked ID, status label | Parent/student/reference, latest 1,000 by issue date, then status. Exact unfiltered count, CSV |
| invoices/InvoiceTable | Billing · invoices.id with profiles, items and students | Month descending, parent, joined child names, gross, package, credit, net, due, tag | Parent search, newest 1,000 generated, local child search and status. Outstanding/overdue/claimed counts and net after search before status. CSV |
| packages/ProductsTable | Packages · package_products.id and categories | Name, category or All classes, single-child flag, lesson count, rate, computed price, validity, holder count | Includes retired, per-product holders |
| packages/PendingPanel | Packages · parent_packages.id | Requested ascending, parent, children, product, reference, value | Shared 1,000 by status then newest requests. Pending count, optional superseded cancellations in source order |
| packages/HeldTable | Packages · parent_packages.id | Parent, children, product, reference, active remaining, start, expiry, status | Same 1,000 excluding pending and superseded. Parent/package/reference search |
| packages/BacklogDrawModal | Packages · package_backlog_preview by purchase | RPC order | One purchase with preview totals. Verify date + student uniqueness or add lesson ID before paging |
| wages/RatesCard | Wages · coaches.id and coach_rates | Name, current amount, effective date | Current rates |
| wages/PayrollCard | Wages · coach_payouts.id | Coach, lessons, gross, Draft/Paid label | Selected month |
| wages/PayoutBreakdown | Wages · embedded coach_payout_items by payout + lesson_session_id | Date then title, fixed | Selected payout, lesson/item/adjustment totals |
| platform/TenantsTable | Platform · platform_tenant_overview by tenant_id | Name, admin state, join code, family/student/class/coach/session counts, attendance date, previous billing | Per-business RPC metrics |
| platform/StrandedPanel | Platform · platform_stranded_parents by parent_id | Joined descending, name, email | No business, loaded count |
| platform/FamilyStatusSection | Platform · parent_tenants with profiles, tenants and students | Parent, email, business, active first, child count | Required name/email, explicit 1,000 with warning. Carry parent + tenant IDs through mapping instead of email/business/index |
| platform/StudentMoveSection | Platform · students.id | Name, tenant label, active first | Required name, 25 before sort |
| referrals/CodesSection | Packages · parent_tenants.id as membership_id | Source order | Tenant |
| referrals/ReferralsSection | Packages · referrals.id | Created descending | Loaded count |
| referrals/RewardsSection | Packages · referral_rewards.id | Earned descending | Derived expiry status |
| trials/UpcomingTable | trial_bookings.id with attendance, student and class | Session date, child, class, status label | Uncancelled from SGT today |
| makeups/UpcomingTable | makeup_bookings.id with attendance, student and class | Session date, child, class, status label | Uncancelled from SGT today |
| trials/TrialPricesSection | class_categories.id and trial_rates | Name, numeric rate | Latest effective through today, unpriced notice |
| assessment/ClassChecklist | classes.id with enrolments and progress | Today first then start | Active classes/enrolments, since SGT today by default. Assessed, total, blocked and outstanding counts |
| components/AssessmentGrid | student_skill_progress by student × skill | Level/skill order and label, student name, grade rank | Selected class, active enrolments, since affects progress. Group and class counts |
| roles/RoleGrid | Admins · tenant_roles.id × admin area, tenant_role_permissions | Role name, fixed area/level order | Holder counts, owner-only changes |
| admins/AdminsTable | Admins · profiles.id with tenant, coach, roles and list-admins | Name, email, phone, coach flag, status | Tenant admins only, loaded count |

### Related lists to preserve

- Platform OwnerModal uses platform_tenant_admins in RPC order for the selected tenant by profile ID. Trials and Make-ups show past unmarked bookings by date with counts. Their student pickers use active students by name, excluding enrolled trial candidates or requiring eligible make-up home classes. Make-up search matches all tokens and shows eight plus remainder.
- Lessons and Calendar use class/date occurrences from schedules, spans, bookings, sessions and marks. Preserve date/time/title order and location/coach filters, including the Lessons needs count before narrowing. Dashboard previews, claims grouped by decision, roster drawers and form pickers are separate from table paging.
- Invoice reminders need complete sibling items across the outstanding set. Billing months group periods and latest runs (200 runs, five per month), undelivered invoices by claim time and blockers by class/date or student. Preserve sealed orphan student/month and pending debit parent/tenant lists independently of invoice filters. Package renewal candidates use parent + student or family and keep the full chosen count.

## Shared behaviour and pilot decision

`components/Table.tsx` owns horizontal overflow, header toggles, aria-sort and local useTableSort.apply. Keep these defaults for every legacy caller. For server results T1 must pass controlled sort state and render rows in response order. `lib/tableSort.ts` puts null, empty/whitespace, em dash and en dash last both ways, compares ISO strings lexically, numbers and booleans numerically, and text via numeric base-sensitive localeCompare. Test natural ordering and accents against the browser before choosing SQL collation. `lib/tableSearch.ts` escapes ilike and quoted PostgREST OR syntax separately and also supports local case-insensitive substring checks. Send raw trimmed text to SQL, including wildcard and grammar punctuation, and compare literal substrings.

`lib/csv.ts` rejects a single response at or above its cap (including sourceCount), quotes comma/quote/newline fields, prefixes dangerous string leaders and downloads UTF-8 with BOM. Preserve that guard. T2 needs a separate complete path using the same ordered relation, snapshot or change detection, exact ID/count checks and full hydration before toCsv/downloadCsv. Abort on any error or permission change. Match child IDs before fetching all invoice items.

### Students SQL boundary

Use read-only RPCs `student_table_page(p_query jsonb)` and `student_table_choices(p_query jsonb, p_column text)` over one scoped relation. The joined, computed fields and overlapping families require one row per student before counting or limiting. Both use security invoker with RLS and explicit authenticated grants. The page wrapper calls the same function with a null column.

- `lib/tableQuery.ts` and `students/domain/studentTableContract.ts` define the request and mapped response. `dao/studentTableQuery.ts` validates shape for callers. Repeat validation in SQL with static expressions for each key, including choice columns. Reject unknown keys, including caller-supplied scope. Derive tenant from authenticated admin, enforce Operations View or Edit, and deny suspended, revoked and platform-only access. Without Packages View or Edit return null coverage, hide payment columns and reject lowOnly or payment filters and choices. Keep postal data within existing authorised links.
- Search student or any linked parent without shrinking hydration. Default to Active and class_sort_key ascending. Active, Inactive, All, Assigned and Unassigned use studentRows.statusLabel and is_active. Combine lowOnly and unclaimedOnly with search and filters. OR values within a column and AND columns. Omitted or empty arrays impose no constraint. Null denotes blank. Use stable IDs for student, level, parent, class, coach and package choices, package product IDs across renewals, distinct ad_hoc and unallocated tokens, literal postal strings, ISO dates, decimal age and lessons remaining, gender and status labels. Match any eligible linked value. Retain selected IDs when choices change.
- Return TablePage<TableChoice> for a single column across all authorised matches except its own selection, using independent offset/limit in p_query. Order by base label then stable value and page through every choice. Append context to distinguish namesakes for display only. A change to a class time or linked parent must not reorder otherwise identical names across page boundaries. Never infer choices from visible rows.
- Sort by the nine existing StudentTable keys. Preserve age on the SGT date, status label, No parent account, first class by Monday-first day/start, then student name for class ordering, and first class coach. Resolve tied classes by ID. A student links to at most one parent account. Test shared family balances across siblings. Append student ID ascending to either direction. Carry complete enrolments, coverage, postal codes and lesson counts. Keep merge candidates across pages and preserve duplicate review permissions.
- StudentPage.total is the exact filtered count. totals are global authorised active, inactive and all counts. unclaimedCount covers active unclaimed search matches before shortcuts and column filters. Use one statement snapshot even for empty results. Zero-based offset must be aligned to limit (1–1,000). Return requested offset. Reset on criteria changes, discard stale responses and show failures explicitly. If pageRange clamps a deleted page, reload at the returned offset before displaying its one-based range. Empty is 0–0.
- Before wiring UI, prove direct requests with matching controls for two tenants, distinct families, namesakes, platform-only, parent, coach, None/View/Edit, separate Packages rights and revocation. Include attempted scope changes, punctuation, missing embeds, simultaneous joins, tied sorts and exact IDs past 1,000. Exercise counts and choices separately. See student_table_access and student_table_order in supabase/tests. T1 tests exercise all nine headers. The local browser check used 1,004 synthetic students, a second page, reversed sort, multiple choices beyond 1,000, gender and Clear all.
