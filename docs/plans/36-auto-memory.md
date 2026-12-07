# #36 Document auto-memory use and summarize OWASP in CLAUDE.md

- Issue: #36 · Branch: `docs/36-auto-memory` from `main` (`b658aba`)
- Requirements: Project 3 "CLAUDE.md & Memory (W10)": auto-memory for persistent project
  context; OWASP Top 10 awareness documented in `CLAUDE.md`

## Explore findings

### What the repository has today

- Auto-memory appears once: `docs/claude/context-management.md:20`, "Claude Code's auto-memory
  keeps cross-session facts about the project and team preferences." It does not say where the
  memory lives, that it is not in git, or what belongs there instead of the docs. "Team
  preferences" also points the wrong way: a team rule belongs in the docs, where the partner sees
  it.
- `CLAUDE.md` imports `docs/claude/security.md` in "Context (imported)" but has no security text
  of its own. Two "Don't" lines touch OWASP (client-supplied ids, SQL by concatenation).
- `docs/claude/security.md` has the full OWASP Top 10 (2021) table, the CSRF and cookie rules,
  the Definition of Done security checklist, secret scanning with push protection, and branch
  protection.
- Prettier keeps Markdown prose as written (`proseWrap` is not set, so `preserve`); `printWidth`
  100 does not wrap prose. `npm run format:check` covers `docs/` and `CLAUDE.md`.

### Claude Code memory documentation (checked 2026-12-06)

Source: <https://code.claude.com/docs/en/memory>. Quotes:

- Location: "Each project gets its own memory directory at `~/.claude/projects/<project>/memory/`."
  The path is under the user's home directory, so it is per user and per project.
- Worktrees: "The `<project>` path is derived from the git repository, so all worktrees and
  subdirectories within the same repo share one auto memory directory. Outside a git repo, the
  project root is used instead." The scope table says "Per repository, shared across worktrees".
- Loading: "the first 200 lines or 25KB of `MEMORY.md`, whichever comes first, load at session
  start." "`MEMORY.md` acts as an index of the memory directory." Topic files are not loaded at
  start-up: "Claude reads them on demand using its standard file tools when it needs the
  information."
- Machine-local: "Auto memory is machine-local. … Files are not shared across machines or cloud
  environments."
- Versus `CLAUDE.md`: `CLAUDE.md` is written by the people ("You"), holds "Instructions and
  rules", loads every session, and project `CLAUDE.md` is shared with "Team members via source
  control". Auto memory is written by Claude, holds "Learnings and patterns", and is "Per
  repository, shared across worktrees". Both are "context", not "enforced configuration".
- Controls: `/memory` lists the memory files, toggles auto memory, and opens its folder;
  `autoMemoryEnabled: false` or `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` turns it off;
  `autoMemoryDirectory` moves it.

### Observed in this project

- Worktrees share one directory, as documented: a session started in a separate `git worktree`
  checkout of this repository (an Orca workspace) was given the memory directory named after the
  main clone's path, not the worktree's. Its session transcripts, by contrast, are stored under a
  folder named after the worktree's own path.
- How the memory is organized (structure only; the contents are one person's and stay out of the
  repository): `MEMORY.md` holds one line per memory, a link plus a short hook, and nothing else.
  Each memory is its own file with frontmatter `name`, `description`, and `type` (`user`,
  `feedback`, `project`, or `reference`); `feedback` and `project` files add **Why** and **How to
  apply** lines, and files link each other with `[[name]]`. This matches the documented index plus
  on-demand topic files.

### Candidate example: a project fact moved from auto-memory into the docs

The issue asks for one real project fact (not a personal working preference) that was kept in
auto-memory and later moved into the docs. The owner chooses (Delivery).

1. **Recommended: what a committed session record may contain.** During Sprint 1 (HW4) the rule
   for session-log excerpts in the public repository (project content only; no names, emails, or
   home-directory paths; raw logs stay outside the repository; the owner approves excerpts before
   they are committed) lived only in auto-memory. In Sprint 2, when the HW5 records for
   `docs/hw5/` were planned, it was written into `docs/plans/12-tdd-skill-v2.md` § Privacy
   (`dedef08`), where the partner reviewed it in the plan's pull request and the plan's privacy
   scan applied it. This is a project rule about the public repository, it mattered to both
   partners, and the move is in git history.
2. Considered and not chosen: the team rule against writing schedule dates into sprint docs and
   issues. It is still only in auto-memory, so it cannot show a completed move; moving it is not
   part of this issue.

### Risks

- The memory docs change between Claude Code versions. `memory.md` names the page and the date it
  was checked, and states only what the page says or what this project observed.
- The example comes from real memory contents. It is described in neutral words, with no names,
  no account names, nothing about who did what, and no real home path (issue criterion 4).
- `CLAUDE.md` is loaded into every session, and so is anything it `@`-imports. `memory.md` and the
  OWASP summary are kept short.
