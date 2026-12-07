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
- Subagents (checked in plan review): "The main conversation's auto memory isn't loaded into
  subagents; the exception is a fork, which inherits the parent conversation and system prompt."
  So `/review-pr`'s subagents, the `security-reviewer` agent, and the CI review (another machine)
  never see one person's auto-memory; what they need must be in the repository.

### Observed in this project

- Worktrees share one directory, as documented: a session started in a separate `git worktree`
  checkout of this repository was given the memory directory named after the main clone's path,
  not the worktree's. Its session transcripts, by contrast, are stored under a folder named after
  the worktree's own path.
- How the memory is organized (structure only; the contents are one person's and stay out of the
  repository). This is the format Claude writes, as observed in the files, not a format the
  project defines: `MEMORY.md` holds one line per memory, a link plus a short hook, and nothing
  else. Each memory is its own file with frontmatter `name`, `description`, and `type` (`user`,
  `feedback`, `project`, or `reference`); `feedback` and `project` files add **Why** and **How to
  apply** lines, and files link each other with `[[name]]`. This matches the documented index plus
  on-demand topic files.

### Candidate example: a project fact moved from auto-memory into the docs

The issue asks for one real project fact (not a personal working preference) that was kept in
auto-memory and later moved into the docs. The owner chooses (Delivery).

1. **Chosen by the owner: what a committed session record may contain.**
   During Sprint 1 (HW4) the full rule for session-log excerpts in the public repository (project
   content only; no names, emails, or home-directory paths; raw logs stay outside the repository;
   the owner approves excerpts before they are committed) was written down only in auto-memory, as
   a `feedback` memory. The HW4 log applied part of it without stating it
   (`docs/hw4/session-log.md:4`: "`<repo>` replaces the local project path"). In Sprint 2, when
   the HW5 records for `docs/hw5/` were planned, it was written into
   `docs/plans/12-tdd-skill-v2.md` § Privacy (`dedef08`), where the partner reviewed it in the
   plan's pull request and the plan's privacy scan applied it. This is a project rule about the
   public repository, it mattered to both partners, and the move is in git history. The memory
   file still holds the rule in full; the example says so, and quotes neither the memory's **Why**
   line nor anything else from it.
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

## Plan

### Files

| File                                | Change                                                                       | Criteria |
| ----------------------------------- | ---------------------------------------------------------------------------- | -------- |
| `docs/claude/memory.md`             | New: where auto-memory lives, how it is organized, what goes where, example  | 1–4      |
| `CLAUDE.md`                         | One "Context (imported)" line for `memory.md`; a 4-line OWASP Top 10 section | 5, 6     |
| `docs/claude/context-management.md` | The auto-memory line (line 20) links to `memory.md`                          | 5        |
| `docs/plans/36-auto-memory.md`      | This plan; commits and verification recorded at the end                      | —        |

No code, test, config, or dependency changes.

### `docs/claude/memory.md` outline (about 60 lines; `CLAUDE.md` imports it into every session)

1. **Where auto-memory lives** (criterion 1): `~/.claude/projects/<project>/memory/`, one per user
   and per project. `<project>` comes from the git repository, so every `git worktree` checkout of
   this repository shares one directory; documented, and observed here. Machine-local: not in
   git, not on the other partner's machine or in cloud sessions, never reviewed. `/memory` shows
   the files and opens the folder. "Checked against <https://code.claude.com/docs/en/memory> on
   2026-12-06."
2. **How this project organizes it** (criterion 1): `MEMORY.md` is an index, one line per memory
   (a link and a short hook); one topic per file, read on demand; update an existing file instead
   of adding a duplicate, delete a memory that turns out wrong. The `name` / `description` /
   `type` frontmatter (`user`, `feedback`, `project`, `reference`) is described as the format
   Claude writes, as observed, not as a project rule.
3. **Auto-memory versus the repository docs** (criterion 1): a small table. Auto-memory: one
   machine, written by Claude, seen by one person, not reviewed, and, while auto memory is on, the
   first 200 lines or 25 KB of `MEMORY.md` load at session start. `CLAUDE.md` and
   `docs/claude/*.md`: checked in, written by the team, seen by both partners and CI, reviewed in
   pull requests, loaded every session through `CLAUDE.md`'s imports.
4. **What goes where** (criterion 2): team rules, architecture, decisions, and anything the
   partner or an agent needs go in the repository docs; auto-memory holds working preferences and
   context that help one person's sessions (how much to explain, where an out-of-repo draft
   lives). Why "an agent": subagents other than forks do not load the main auto-memory, so
   `/review-pr`'s subagents and `security-reviewer` never see it, and the CI review runs on another
   machine. A memory that turns out to matter to both partners moves into the docs in a pull
   request; from then on the docs are the source of truth, and the memory file may be trimmed to
   a pointer (it can stay, as in the example, but the docs win where they differ). This project
   also keeps no secrets, passwords, or tokens in auto-memory: it is plain text on disk, and
   `security.md` keeps secrets only in `.env.local` and the hosting provider.
5. **Example** (criterion 3): candidate 1, chosen by the owner, in neutral words: a project fact,
   where it was kept, when and why it moved, the commit that moved it, and that the memory file
   still exists.

Criterion 4 applies to the whole file: no names, emails, account names, or real home paths; only
the generic `~/.claude/projects/<project>/memory/`.

### `CLAUDE.md`

- "Context (imported)" gets one line after the context-management line:
  `- Auto-memory versus the repository docs, and what goes where: @docs/claude/memory.md`.
- A new security section after "Key invariants": its heading points to `security.md`, then four
  one-line bullets in the order the criterion lists (each line at most
  100 characters; Prettier keeps Markdown prose as written). Every claim carries the label of the
  `security.md` row or section it comes from (plan review B1). Exact text as committed (after the
  pre-review gates, below), lengths measured:

  ```markdown
  ## Security (OWASP Top 10; all ten rows and CSRF in [security.md](docs/claude/security.md))

  - **A01 access:** role checks in every server action and route handler; ownership from the session.
  - **A03 injection:** parameterized SQL only; every request body is validated before use.
  - **A02/A05/A07 auth:** salted hashes, sign-in lockout, 8 h sessions, no secrets in repo or logs.
  - **Gates:** `npm audit` (A06), secret scanning (A05), `npm ci` and branch protection (A08).
  ```

  Claim → source: role checks in every server action and route handler, ownership from the
  session → A01 row; parameterized SQL, request body validated before use → A03; salted hashes,
  no secrets in logs → A02; sign-in lockout, 8 h sessions → A07; no secrets in the repo → A05;
  `npm audit` → A06; secret scanning → "Secrets detection gate", which enforces A05's "no
  secrets in the repo" (`security.md` gives the gate no row, and nothing in the A02 row is about
  it);
  `npm ci`, branch protection → A08. CSRF is its own line in `security.md` ("Plus **CSRF**"), so
  the heading names it instead of filing it under an A-row. Code review asked for the pointer in
  the heading, so the section is literally four lines, as the issue's "3–4 line" wording says.

### `docs/claude/context-management.md`

Line 20 becomes: `Claude Code's auto-memory keeps one person's cross-session working context; what
belongs there and what belongs in these files is in [memory.md](memory.md).` This also drops
"team preferences", which now belong in the docs.

### No test files (decision for review)

`testing.md` makes red → green mandatory for behavior changes. This issue changes only Markdown:
no code path, so no `it.todo`, red, or green commits, as in the other docs-only work (#12's HW5
records, #28). A test that greps the docs for phrases would pin wording, not behavior, and a
permanent link checker is not asked for by the issue. Each criterion is verified by the checks
below instead, and the results are recorded in this file.

### Commits

Planned list; the record table under "Implementation and verification" supersedes it (it adds the
fix commits and the record commit's final name).

1. `docs(claude): add memory.md on auto-memory and the repository docs (#36)` — criteria 1–4.
2. `docs(claude): link memory.md from CLAUDE.md and context-management.md (#36)` — criterion 5.
3. `docs(claude): summarize the OWASP Top 10 in CLAUDE.md (#36)` — criterion 6.
4. `docs(plan): record commits and verification (#36)` — the commit table and check results.

### Verification

1. Self-check before every commit:
   `npm run lint && npm run format:check && npm run typecheck && npm test`. Before review, also
   `npm run test:coverage`, `npm run test:integration` (own test database), and `npm run build`,
   although nothing here can change their result.
2. Criteria 1–3: read `memory.md` against each clause of the criterion, and each memory fact
   against the quotes in Explore.
3. Criterion 4: a case-insensitive `grep` of the changed files for home-directory paths, an
   email pattern, and the team's personal and account names (the name pattern is kept outside
   the repository, so the names are not committed here); finds nothing.
4. Criterion 5: `grep -n "memory.md"` on `CLAUDE.md` (inside "Context (imported)") and on
   `context-management.md`.
5. Criterion 6: the section is a heading that points to `security.md` plus four bullets, in the
   criterion's order. Each claim is checked against the claim → source list above: the A-label
   on the line names the same row (or the "Secrets detection gate" section) of `security.md` that
   states it.
6. Criterion 7: `npm run format:check` passes; every relative link and `@` import added resolves
   to a file on the branch (a one-off check from the scratchpad, not committed).
7. Before code review: the `security-reviewer` agent and the `/review-pr` C.L.E.A.R. checklist in
   a fresh read-only subagent on `git diff origin/main...HEAD`.

### Owner decisions

- **The example** (Delivery: "Choose the example with the owner"): the owner chose candidate 1
  (project facts only).
- **No test files** for a docs-only issue (above): agreed by the owner and in plan review.

### Plan review

Reviewer B requested changes: one blocking item and seven nits, all taken in this revision.
B1: OWASP labels now match `security.md` row by row, with a claim → source check. N1: the rule
was written down in full only in auto-memory; the HW4 log applied part of it. N2: the moved
memory still exists, the "trim" rule is softened, it is a `feedback` memory, and its **Why** line
is not quoted. N3: "a separate `git worktree` checkout", no tool name. N4: frontmatter is the
format Claude writes (observed); the 200-line / 25 KB load applies while auto memory is on. N5:
the no-secrets rule is this project's. N6: subagents other than forks do not load the main
auto-memory (quoted from the docs), which is why anything an agent needs goes in the docs. N7:
the owner's choice is recorded above.

### Not in scope

- Moving other auto-memory facts into the docs, editing anyone's auto-memory, or changing
  `security.md`'s table.

## Implementation and verification

### Commits

| Phase     | Commit    | What                                                                        |
| --------- | --------- | --------------------------------------------------------------------------- |
| Explore   | `fa35204` | Findings: repository today, memory docs, observations, example candidates   |
| Plan      | `30a0ec1` | Plan: files, `memory.md` outline, OWASP draft, no test files, verification  |
| Plan      | `e59c833` | Plan review B1 and N1–N7                                                    |
| Implement | `3168a11` | `docs/claude/memory.md` (criteria 1–4)                                      |
| Implement | `2a192d0` | `CLAUDE.md` import and `context-management.md` link (criterion 5)           |
| Implement | `fa2ab4e` | OWASP Top 10 section in `CLAUDE.md` (criterion 6)                           |
| Fix       | `fa918bd` | Plan: quoted link as a code span (found by the link check), scan wording    |
| Fix       | `d871d6f` | `memory.md`: pre-review gate findings                                       |
| Fix       | `643fdbe` | `CLAUDE.md`: A02 logs, secret scanning labelled A05, "all ten rows" pointer |
| Record    | `0d0ed46` | Commit table, check results, gate findings                                  |
| Fix       | this      | Code review nits N1–N4: pointer in the heading, line breaks, wording        |

### Results (at `643fdbe`; format, privacy, and link checks rerun after the code-review nits)

| Check                                                                           | Result                                                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run lint && npm run format:check && npm run typecheck && npm test`         | Pass before every commit; 265 unit tests                                            |
| `npm run test:coverage`                                                         | Pass; per-module thresholds unchanged (no code changed)                             |
| `npm run test:integration` (own throwaway test database)                        | Pass, 25 tests in 5 files                                                           |
| `npm run build`                                                                 | Pass                                                                                |
| Criteria 1–3: `memory.md` read clause by clause against the docs                | Met; every memory fact matches a quote in Explore or a docs quote checked in review |
| Criterion 4: privacy `grep` over every changed file                             | Nothing found                                                                       |
| Criterion 5: `memory.md` in "Context (imported)" and in `context-management.md` | `CLAUDE.md:24` (`@docs/claude/memory.md`); `context-management.md:20-21`            |
| Criterion 6: heading pointer plus four bullets, claim → source                  | Every claim matches its A-row or the "Secrets detection gate" section               |
| Criterion 7: format check and link check                                        | Pass; 6 added links and imports resolve, including the `#privacy` anchor            |

### Pre-review gates

Run on `git diff origin/main...HEAD` at `fa918bd`; outputs kept outside the repository.

- **`security-reviewer`:** no blocking findings, four non-blocking. Taken: the A02 row's "no
  secrets in logs" added; secret scanning labelled A05; the pointer says `security.md` has all ten
  rows (the four lines cover seven); `memory.md` also keeps connection strings and data read from a
  database (guest emails, password hashes) out of auto-memory.
- **C.L.E.A.R. checklist** (fresh subagent without edit tools): Approve, five non-blocking and four
  nits. Taken: this record commit; `type` frontmatter cited from the docs (checked: "Claude records
  the kind as a `type` field in the memory file's frontmatter"), the rest kept as observed; a main
  session on the writer's machine, including a `/review-pr` session there, still loads the writer's
  memory; plans count as repository docs, since the example's rule moved into one; "by default"
  location and `autoMemoryDirectory`; `/memory` worded as the docs do; `dedef08` as a full SHA;
  secret scanning labelled A05 (same as above). Not taken: adding "another guest's entry → 404" to
  the A01 line, which does not fit in 100 characters; "ownership from the session" states the
  rule, and the full row is one link away and imported.
- The A05 label for secret scanning narrows plan review B1's "A02/A05": both gates found nothing in
  the A02 row that secret scanning enforces. Reviewer B re-checks it in the code review.

### Code review

Reviewer B approved at `0d0ed46` with no blocking findings (OWASP rows match `security.md`, A05
for secret scanning is correct, the memory-doc claims are verified, privacy and links are clean)
and four nits, all taken: N1 the pointer moved into the heading, so the section is four lines; N2
plan line breaks fixed; N3 decisions attributed to the owner and plan review; N4 the planned commit
list notes that the record table supersedes it.
