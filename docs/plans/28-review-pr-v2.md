# #28 HW5: `/review-pr` v1 → v2 and Playwright MCP

## Explore

**Starting point.** `/review-pr` v1 and the hooks are in PR #27 (`chore/13-claude-quality-tools`),
approved but not merged, so this branch starts from it and retargets to `main` after #27 merges.
`.mcp.json` on `main` has one server, `tablequeue-db` (DBHub, read-only). The staff side (#15) has
only its explore and plan commits, so no staff UI exists yet. The guest side (#14) is draft PR #23.

**Real tasks for v1.** Two open PRs: #23 (the partner's guest queue, a draft that its author
said would be reviewed with `/review-pr` once #13 lands) and #27 (the human's own PR, which
exercises the "human is the author" path). Both were run headless with
`claude -p "/review-pr <n>" --output-format stream-json`, so the full transcript of each exists.

**What the v1 transcripts showed** (details and quotes in `docs/hw5/char-lv/task-1-…` and
`task-2-…`):

1. On #23 the diff was cut with `head -c 60000`, and the security sub-agent saw no code until a
   second request.
2. Three `for` loops were refused by the permission check: v1 asks for `git show --name-only`
   once per commit.
3. Changed files were read from the working tree, which in task 1 was another branch.
4. Earlier reviews were not gathered. On #27 the CI AI review's finding was repeated as new; on
   #23 a pending item from the human's earlier review was dropped.
5. The Stop hook ran `npm test` in both read-only sessions and sent back bcrypt timeouts caused by
   load, costing a turn each.
6. The reviews themselves were right: nine line references checked, all correct.

**MCP options.** HW5 lists database, Playwright, GitHub, and Figma servers. The database server is
already there (#12). Playwright fits next: #17 needs a Playwright end-to-end test, and nobody has
seen the guest UI run in a browser yet. `@playwright/mcp` latest is 0.0.86. Google Chrome is
installed, which is the server's default browser.

## Plan

**Skill v2** (`.claude/skills/review-pr/`): keep v1 word for word as `v1.md`. Change only the
gathering and the hook handling, one change per finding above: the diff to a file with
`git diff --output`, one `git log --name-only` for TDD history, `git show`/`git grep` on the PR
head, earlier reviews in step 1 with a rule against repeating them and a "Reviewed at `<sha>`"
line, a one-line rule for Stop-hook failures, and `--comment` for merged or closed PRs. Keep the
C.L.E.A.R. table, the verdict rules, the review shape, and the human gate. `CHANGELOG.md` gives
each change with its evidence. Run v2 on #23 again (same input as task 1) and on a PR it has not
seen.

**MCP:** `claude mcp add --scope project playwright -- npx -y @playwright/mcp@0.0.86 --isolated
--output-dir .playwright-mcp`, then `npm run format`. `--isolated` gives every session a clean,
signed-out browser; `.playwright-mcp/` is git-ignored. Demonstration: run PR #23's head locally,
then have a headless session register a guest, join, and wait without reloading for the called
and seated states. Until #15 exists, "call" and "seat" are stood in for by one compare-and-set
`UPDATE` each, and every read goes through `tablequeue-db`. The run must report the locators that
worked, for #17. Document the setup in `docs/claude/mcp.md` and point `CLAUDE.md` at it.

**Records:** `docs/hw5/char-lv/` (README, one page per run, the MCP demonstration, screenshots,
the retrospective), linked from `docs/hw5/README.md`.

**Not in scope:** changing #13's Stop hook (a follow-up with its own tests) and the #17 test
itself.

## Verification

- `npm run lint && npm run format:check && npm run typecheck && npm test` before each commit.
- Every finding in a posted or recorded review is checked against the PR head.
- `claude mcp get playwright` shows the project scope; the demonstration's database reads confirm
  each UI step.
