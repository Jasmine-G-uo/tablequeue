# Auto-memory and the repository docs

Two places give Claude Code context across sessions: Claude Code's **auto-memory**, which Claude
writes on one machine, and the **repository docs** (`CLAUDE.md`, `docs/claude/*.md`, and the other
committed docs such as the plans in `docs/plans/`), which the team writes and reviews. This file
says how each works here and what goes where.

Checked against the Claude Code memory documentation
(<https://code.claude.com/docs/en/memory>) on 2026-12-06. If Claude Code changes, re-check there.

## Where auto-memory lives

- By default in `~/.claude/projects/<project>/memory/`: one directory per user (it is under the
  home directory) and per project. The `autoMemoryDirectory` setting can move it.
- `<project>` is derived from the git repository, so **all `git worktree` checkouts of this
  repository share one memory directory**, and so do its subdirectories. Observed here too: a
  session in a separate worktree checkout uses the main clone's memory directory.
- It is **machine-local**: not in git, not on the other partner's machine, not in cloud sessions or
  CI, and never reviewed.
- Subagents do not load it, except forks: "The main conversation's auto memory isn't loaded into
  subagents; the exception is a fork". `/review-pr`'s subagents and the `security-reviewer` agent
  never see it. A new main session on the same machine does load it, in any worktree: a
  `/review-pr` session run on the writer's machine still sees the writer's memory.
- `/memory` lists the `CLAUDE.md` and memory locations, opens the auto-memory folder, and turns
  auto-memory on or off.

## How this project organizes it

- `MEMORY.md` is an **index**: one line per memory, a link and a short hook, nothing else. While
  auto-memory is on, its first 200 lines or 25 KB load at the start of every session, so it stays
  short.
- **One topic per file.** Topic files are not loaded at start-up; Claude reads them when a topic
  is relevant. Update an existing file instead of adding a duplicate, and delete a memory that
  turns out wrong.
- Each file's frontmatter has a `type`, which the docs define: `user`, `feedback`, `project`, or
  `reference`. Observed in the files Claude writes here, not a project rule: `name` and
  `description` in the frontmatter, **Why** and **How to apply** lines in `feedback` and `project`
  files, and `[[name]]` links between files.

## Auto-memory versus the repository docs

|                 | Auto-memory                                         | `CLAUDE.md` and `docs/claude/*.md`                  |
| --------------- | --------------------------------------------------- | --------------------------------------------------- |
| Where           | One machine, `~/.claude/projects/<project>/memory/` | Checked into the repository                         |
| Written by      | Claude, during one person's sessions                | The team, in pull requests                          |
| Seen by         | That person's main sessions                         | Anyone with the repository, including agents and CI |
| Reviewed        | Never                                               | In pull requests, like code                         |
| Loaded          | `MEMORY.md` at start (while on); topics on demand   | `CLAUDE.md` and its `@` imports at every start      |
| Source of truth | No                                                  | Yes: where the two differ, the docs win             |

## What goes where

- **Repository docs:** team rules, architecture and decisions, workflow, and anything the partner
  or an agent (a reviewer subagent, `security-reviewer`, the CI review) needs.
- **Auto-memory:** working preferences and context that help one person's sessions, such as how
  much to explain, how that person likes a draft shown before it is posted, or where an
  out-of-repository draft lives.
- **Moving a fact:** when something in auto-memory turns out to matter to both partners, write it
  into the right doc in a pull request: a `docs/claude/` file for a lasting team rule, or the plan
  of the issue it governs. From then on the docs are the source of truth; the memory file may be
  trimmed to a pointer.
- **Never in auto-memory:** secrets, passwords, tokens, connection strings, or data read from a
  database (guest emails, password hashes). It is plain text on disk and never reviewed, and this
  project keeps secrets only in `.env.local` and the hosting provider ([security.md](security.md)).

## Example: a project fact moved into the docs

During Sprint 1 (HW4), the full rule for what a committed session record may contain was written
down only in auto-memory: project content only; no names, emails, or home-directory paths; raw
logs stay outside the repository; excerpts are approved before they are committed. The HW4 log
applied part of it (`<repo>` replaces the local project path, [session-log.md](../hw4/session-log.md))
without stating the rule.

In Sprint 2 the HW5 records for `docs/hw5/` were planned, and the rule now mattered to both
partners. It was written into the plan's Privacy section,
[12-tdd-skill-v2.md](../plans/12-tdd-skill-v2.md#privacy) (commit
`dedef08aa210467007ee7b0b9d5f8e1d127c19f5`), where the partner reviewed it in the plan's pull
request and the plan's privacy scan applied it. The memory file still exists; for those records the
plan is now the rule both partners follow.
