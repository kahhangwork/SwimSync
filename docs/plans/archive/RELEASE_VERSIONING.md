# Release versioning

Completed in v1.1.0. See [the release runbook](../../RELEASES.md) for live procedures.

Original scope was to implement phases 1–4 in the isolated worktree. Leave sibling checkouts, production, databases and drivers untouched. No merge, publishing, schema changes or public release site.

### 1. Release CLI and internal notes

Build a Node CLI with read-only preview by default. Calculate patch increments unless minor or major is explicitly selected. Require explicit initialisation for `v1.0.0`.

⚠ RISK 2 MITIGATION Reject inconsistent remote tags, incomplete history and non-descendant candidates. Skip docs-only changes, empty product diffs and already released SHAs.

⚠ RISK 5 MITIGATION Generate private notes from commit subjects since the previous release, supplied customer summary and guide impact. Stage them atomically under the Git common directory keyed by SHA and version. Preserve them across retries. Document clone-local persistence and recovery limits. Keep notes out of tag messages.

### 2. Shared deploy workflow

Integrate preview and finalisation into the existing deploy skill without weakening its gates.

⚠ RISK 1 MITIGATION Require explicit verification of each affected production surface against the candidate SHA, including applicable backend checks. Reject superseded builds, missing evidence and remote main mismatches. Apply the same checks to initialisation. Recheck remote main after publication and report any race for reconciliation.

⚠ RISK 2 MITIGATION Atomically create the immutable annotated version tag and update annotated `swimsync-live` using an explicit lease on its previous remote object ID. Both target the verified SHA. Permit only the validated version in messages. Prohibit unconditional force and non-atomic fallback. Reconcile remote state before retrying.

### 3. Public version endpoint

⚠ RISK 3 MITIGATION Resolve only the fixed repository’s live tag through the Admin server using a repository-scoped read-only token. Validate the annotated tag and message. Return only the version or a generic unavailable response. Bound upstream calls with caching and timeouts. Allow credential-free cross-origin reads from the app. Never expose upstream errors or credentials.

### 4. Client displays

⚠ RISK 4 MITIGATION Embed each app’s own Vercel build identifier at build time. Label live version and loaded build separately in the shared Admin sidebar panel, coach settings and parent profile. Refresh on focus with bounded requests. Preserve the build and show unavailable on failure. Keep navigation and sign-out usable offline.

### Pre-commit gate

Block if any box remains unchecked.

- [x] **Priority** Local bare remote tests reject stale leases, superseded candidates and partial publication. Retries preserve notes and tags.
- [x] **Priority** Mocked API tests prove response isolation, malformed tag rejection and safe failure.
- [x] Preview, baseline, increments and skips pass.
- [x] Both apps pass mocked display and refresh tests plus typechecks. No production calls or sibling changes.
