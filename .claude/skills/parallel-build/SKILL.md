---
name: parallel-build
description: Only on explicit request, coordinate bounded engineering tasks and independent verification for one change.
disable-model-invocation: true
---

# Parallel build

The main session coordinates. Read the project instructions and [project constraints](project.md)
first. Stop if missing. This workflow grants no permission to commit, push or deploy.

1. Pick one independently testable change. Record branch, HEAD, status including staged
   and untracked files, existing edits and owners. Exclude unrelated work. Pin shared
   contracts and assign each write path once, including new tests. Keep shared files with
   the coordinator. Order dependent tasks. Use the fewest independent writers needed,
   within available slots. With limited capacity, queue tasks or implement serially.
2. Start fresh workers named by task, such as engineer-pagination. Pass the brief below
   and applicable project rules. Use the named role when available. For a generic fallback
   start a fresh worker without inherited conversation and supply the corresponding
   `.claude/agents/<role>.md` body, excluding frontmatter. Report fallback use. Require
   the worker to confirm the role and scope. If a role cannot be honoured, stop.
   Workers never delegate. Reserve plan-reviewer for the separate planning workflow.
3. On conflict, unexpected edits, changed HEAD or missing dependency, stop affected writers,
   preserve work and reconcile ownership before redispatch. Do not discard anyone's edits.
   Join all writers. Check status and the full staged, unstaged and new-file contents
   against the baseline and ownership list. Resolve integration issues and run the required
   checks as coordinator. Freeze writes during verification.
4. Start a fresh independent verifier with no writer history. Provide the requirements,
   baseline, exact changes (including new files) and check evidence, screened for sensitive
   data. For readers without shell access supply the diff directly. Never send credentials
   or real customer records. A verifier gets no write paths. Require a supported PASS for
   every criterion. Missing evidence or independence blocks completion. Repair failures,
   rerun affected checks and repeat with a fresh verifier on the final change.
5. Coordinator reports task owners, results, gaps and remaining gates. Follow project
   review and release rules separately. On interruption hand off base, paths, progress,
   evidence and next safe action. Recheck the live checkout on resume.

## Brief to copy

- Task ID, role, goal and base SHA
- Existing edits, exact write paths (or none), forbidden paths and resources
- Dependencies, shared contracts and relevant project instructions
- Acceptance examples, negative cases and permitted checks
- Stop conditions, evidence to return and outstanding decisions

## Reuse

Copy the engineer and verifier Markdown files, matching Codex adapters, this skill and
its relative link into a project. Replace project.md with its local rules before use.
The plan reviewer depends on the separate plan-review skill. Role instructions express
responsibilities. They do not create a permission sandbox.
