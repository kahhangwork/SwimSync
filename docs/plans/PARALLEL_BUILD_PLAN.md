# Wave 15.1 · Portable parallel builds

Historical setup. For current dispatch and verification use [parallel-build](../../.claude/skills/parallel-build/SKILL.md).

1. Keep project-local `engineer`, `verifier` and `plan-reviewer` Markdown bodies in `.claude/agents`. Add thin `.codex/agents` TOML adapters pointing to the matching bodies. Preserve existing plan review and its invocation rules. Leave global configuration, models, permissions, application, CI and release policy unchanged.

   **⚠ RISK 3 MITIGATION** Give each fresh worker the matching role body, ignoring Claude frontmatter in Codex. If native dispatch is unavailable, use an independent generic worker with the same instructions and constraints. Stop if the required role or independence cannot be provided.

2. Add explicitly invoked `parallel-build` and its relative `.agents/skills` link. Separate the portable procedure and task brief from SwimSync rules. The coordinator chooses the fewest workers needed within available slots.

   **⚠ RISK 1 MITIGATION** Record baseline changes and ownership. Assign named tasks with disjoint exact write paths, acceptance criteria and permitted checks. Serialize dependencies. Stop on overlap or unexpected edits and preserve existing work. Reserve shared database, server and driver operations for coordinator scheduling under `docs/WORKTREES.md`. Respect overnight restrictions, migration ownership and shared document rules.

   **⚠ RISK 2 MITIGATION** Engineers report edits, checks and blockers. After writers finish, a fresh read-only verifier inspects the combined changes against acceptance criteria. Require evidence, return failures for repair and repeat verification. Prohibit worker delegation, staging, commits, integration and release. The coordinator alone owns these gates. Reserve `plan-reviewer` for plan review.

3. Extend `scripts/test-agent-setup.sh` with Bash 3.2-compatible checks. Index the live reference and link from the Waves 16–19 guide and handover in the owning checkout.

   **⚠ RISK 4 MITIGATION** Check all three role mappings and skill links. Prove failure on a broken mapping and success on a benign edit in scratch fixtures. Run read-only dispatch smoke tests where available. Report native discovery, fallback and skipped checks separately.

### Pre-commit gate

**Highest priority**

- [ ] Ownership, shared-resource restrictions and independent verification are explicit.
- [ ] Existing review and release gates remain intact.

**Also required**

- [ ] Setup checks and negative proof pass. Documentation links resolve.
- [ ] Inspect staged paths and complete commit review. Commit locally only. No push or deploy.
