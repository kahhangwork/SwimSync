# SwimSync in Codex

Read and follow [CLAUDE.md](CLAUDE.md) before starting work. It holds the shared project rules.
Start with [HANDOVER.md](HANDOVER.md) and the relevant feature maps as directed there.

- Use `$name` for a project skill written as `/name`. The links under `.agents/skills`
  point to the originals in `.claude/skills`. Edit the originals. Add a relative link for each new skill.
- For interactive questions use the available question tool or ask in chat. For Monitor or
  background Bash use the same watcher scripts in a background terminal and poll the process.
- Use the plain Git worktree procedures in the skills. Keep the session in its own checkout.
  Claude and Codex share the database, ports, branch ownership and documentation rules.
- During commit review, Codex authors use `scripts/claude-review.sh`. An outside reviewer
  only reports findings. Never start a nested review, edit, commit or deploy as reviewer.
- Check that the project Bash hooks in `.codex/hooks.json` are trusted and active before shipping.
  If unavailable, stop before pushing to main or deploying. Always follow the deploy skill.
  Start Codex in the checkout being deployed so the hook checks the right Git directory.
- Overnight automation remains Claude-only. Respect the shared overnight restrictions.
