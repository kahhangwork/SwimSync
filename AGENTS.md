# SwimChapter in Codex

Read and follow [CLAUDE.md](CLAUDE.md) before starting work. It holds the shared project rules.
Start with [HANDOVER.md](HANDOVER.md) and the relevant feature maps as directed there.

- Use `$name` for a project skill written as `/name`. The links under `.agents/skills`
  point to the originals in `.claude/skills`. Edit the originals. Add a relative link for each new skill.
- When you have multiple clarification questions, ask them together as a numbered list
  in one chat message. If the user answers only some, acknowledge their answers and
  wait for the rest before proceeding. Use the interactive question tool only for a
  single standalone question.
- For Monitor or background Bash use the same watcher scripts in a background terminal
  and poll the process.
- Use the plain Git worktree procedures in the skills. Keep the session in its own checkout.
  Claude and Codex share the database, ports, branch ownership and documentation rules.
- During `$commit-review`, Codex authors use `scripts/claude-review.sh`. I authorise Codex
  to run this script and send the code, diffs and project documentation relevant to the
  current change to Anthropic for independent, read-only review. Keep the script's data
  checks in place. Never send secrets, credentials or real customer data.
  Before running it, inspect the diff, untracked files and file names for sensitive data.
  The script can miss names, addresses and international phone numbers.
  An outside reviewer only reports findings. Never start a nested review, edit, commit
  or deploy as reviewer.
- Check that the project Bash hooks in `.codex/hooks.json` are trusted and active before shipping.
  If unavailable, stop before pushing to main or deploying. Always follow the deploy skill.
  Start Codex in the checkout being deployed so the hook checks the right Git directory.
- Overnight automation remains Claude-only. Respect the shared overnight restrictions.

- For explicit $parallel-build use the shared skill and role bodies. Reuse available engineers through follow-up tasks. When [verification](01_SESSION_WORKFLOW.md#verification) requires a verifier, start one without inherited conversation.

Coordinators follow [subagent cleanup](01_SESSION_WORKFLOW.md#subagent-cleanup) from dispatch through session close. Only the main session coordinator may delete its own completed children.
