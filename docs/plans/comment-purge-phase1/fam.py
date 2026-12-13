import json,re,collections
FAM=[  # (family, title, regex on class_id) — first match wins
 ('F01','SGT dates & clocks (JS)', r'^(sg-date|js-date|sept-month|test-tz|zoneless)'),
 ('F02','SQL clock: app_now / pinned test clock', r'^(sql-now|clock-pin|psql-session-tz|test-literal-date|bench-straddles)'),
 ('F03','Grants & privileges on new objects', r'^(grant-|policy-without-grant|accepted-residue|decision-pinned|rls-not-enabled)'),
 ('F04','RLS policy shape, visibility and roles', r'^(role-from-signup|policy-|rls-|money-policy|money-gate|platform-admin|insert-select-rls|postgrest-embed-null|test-rls-probe|column-pin)'),
 ('F05','SECURITY DEFINER & trigger semantics', r'^(secdef|trigger-|before-insert|plpgsql|pg-self|design-no-trigger|audit-entity|cross-tenant-move|sql-null-gate|sql-toctou|check-then-insert|rpc-bypass|ui-only-guard|session-user-lock)'),
 ('F06','PostgREST / supabase-js query traps', r'^(postgrest|supabase-select|upsert-|unordered-limit|srf-order)'),
 ('F07','Schema change ripples (types, callers, FKs)', r'^(generated-types|read-fn-from-db|fn-|drop-function|enum-removal|fk-|cascade-|schema-|allowlist-guard|expand-contract|migration-zero|unmaintained|wrong-column|db-constraint|null-distinct|ci-gitignored)'),
 ('F08','Billing guards, completeness & seals', r'^(billing-guard|attendance-guard|guard-|batch-probe|billing-(unclearable|two-switches|completeness|ordering|projection|seal|run-status)|backfill-seals|vacuous-empty|fixture-unbillable|seed-tenant-sealed|refusal-ordering|side-effect-before-gate|display-filter-as)'),
 ('F09','Single source of truth / twin drift', r'^(twin-|single-source|billing-duplicate|parallel-registry|billable-status|billing-floor|duplicate-weekday|tier-boundary|design-token-merge|shared-component)'),
 ('F10','Billing arithmetic & money semantics', r'^(money-axis|number-coercion|signed-balance|price-vs|snapshot|coverage-sum|credit-drawdown|sql-lpad|billing-(entitlement|attendance|concurrency)|reconcile-scope|tenant-filter|claimed-row|lesson-session-writer|resend-idempotency|csv-export|parent-tenant-link)'),
 ('F11','Tests green for the wrong reason', r'^(test-|fake-proof|mutation-proof|pgtap|codemod|rntl|twin-drift-test|trigger-resets-fixture|vitest|guard-vacuous|driver-vacuous|driver-silent-miss|driver-coverage-claim|driver-retry|driver-cannot-say|source-guard)'),
 ('F12','UI driver waits & locators', r'^(driver-(click|overlay|ambiguous|brittle|ordinal|unscoped|innertext|px|absence|dialog|helper|copy|persona|auth|bundle|shared-bundle|cold)|floating-panel|table-column|ui-geometry|local-env-sleep|nightly-red)'),
 ('F13','UI driver fixtures', r'^(driver-fixture|fixture-)'),
 ('F14','RN-web / Expo screens & routing', r'^(rn-web|nativewind|react-effect|router-|tab-stack|screen-early|setstate|ui-race|public-route|client-identity|loading-unmounts|stale-async|sg-date-frozen|presentational-nav|role-routing|role-gate|html-radio|table-sr-only|tailwind|css-comment|dedupe-at-fetch|tenant-data-palette)'),
 ('F15','Deploying & proving what is served', r'^(deploy|cli-v3|edge-|deno-cdn|auth-redirect|supabase-config|rollback|watcher-empty|prod-readonly|mutation-proof-left|ui-path-holds|dev-server|local-env-hot)'),
 ('F16','Worktrees & the shared local stack', r'^(worktree|db-reset|seed-only|destructive-git|shared-next)'),
 ('F17','Shell & source-scanning tooling', r'^(shell-|path-keyed|postgres-regex|doc-size)'),
 ('F18','Auth roles & identity', r'^(role-from-signup)'),
 ('F19','Facts restating the code / by design', r'^(schema-fact|by-design|pg-self)'),
]
def fam(c):
    for f,t,rx in FAM:
        if re.search(rx,c): return f
    return 'F99'
if __name__=='__main__':
    R=json.load(open('rows.json'))
    for r in R: r['family']=fam(r['class_id'])
    json.dump(R,open('rows.json','w'))
    c=collections.Counter(r['family'] for r in R)
    T=dict((f,t) for f,t,_ in FAM)
    for f in sorted(c): print(f,T.get(f,'unmatched'),c[f])
    print('unmatched',sorted({r['class_id'] for r in R if r['family']=='F99'}))
