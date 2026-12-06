# Task 1: `/review-pr` v1 on PR #23 (guest queue, #14)

Curated session log, cut down to the steps that matter for HW5. Local paths are shortened to
`<scratchpad>` and `<tool-results>`, and people are named by role.

| What          | Value                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull request  | [#23](https://github.com/Jasmine-G-uo/tablequeue/pull/23), `feature/14-guest-queue`, draft, 68 commits, head `f73ef47`                                                     |
| Skill version | v1 ([`v1.md`](../../../.claude/skills/review-pr/v1.md)), from the checkout on `chore/13-claude-quality-tools`                                                              |
| How it ran    | Headless, `claude -p "/review-pr 23" --output-format stream-json --verbose --allowedTools Agent Task`                                                                      |
| Result        | 16 turns, 100 s, then one more turn of 34 s forced by the Stop hook. Draft verdict **Approve**, 4 non-blocking findings                                                    |
| Posted        | As a comment review, because the PR is a draft: [review 6207972356](https://github.com/Jasmine-G-uo/tablequeue/pull/23#pullrequestreview-6207972356), 2026-12-06 03:08 UTC |
| Screenshot    | [review-01-pr23-v1-posted.png](screenshots/review-01-pr23-v1-posted.png)                                                                                                   |

The human had already approved posting both v1 reviews when giving the task. Before posting, the
draft's line references were checked against the PR head (`git show pr-23:<path>`): all of them
were correct. The draft was posted unchanged.

## What happened, step by step

**1. Gather.** The first call followed step 1, then cut the diff short on its own:

```text
> Bash: gh pr view 23 --json number,title,body,author,isDraft,baseRefName,headRefName,
        closingIssuesReferences,files,commits && gh pr checks 23; gh pr diff 23 | head -c 60000
```

The output was too large for one result, so it was saved to `<tool-results>/bocajj2xx.txt`. That
file held the JSON and only the start of the diff.

**2. The per-commit check (refused).** v1 step 5 says to run `git show --name-only <sha>` for each
commit. With 68 commits, the reviewer wrote a loop, and Claude Code's permission check refused it
before it ran:

```text
> Bash: git fetch -q origin pull/23/head:pr-23 main && git log --format='%h %s' origin/main..pr-23 | head -80;
        for f in src/lib/queue-service/guest.ts "src/app/(guest)/queue/actions.ts" …; do echo "=== $f"; git show "pr-23:$f" | cat -n; done
   ERROR: A variable in this command can't be checked before it runs
…
> Bash: for c in $(git log --format=%h origin/main..pr-23 --grep='\[red\]\|\[green\]\|pin '); do …; git show --name-only --format= $c; done
   ERROR: A variable in this command can't be checked before it runs
> Bash: git log --name-only --format='-- %s' origin/main..pr-23 --grep='\[red\]' --grep='\[green\]' --grep='pin '
```

The third form, one `git log --name-only`, worked. v2 makes it the instruction.

A `git grep` with shell globs (`proxy* src/proxy*`) was refused the same way.

**3. The security sub-agent got a cut-down diff.** The first brief to `security-reviewer` pointed it
at the truncated file and at the working tree:

```text
> Agent (security-reviewer): "… the working tree is on another branch. So read the PR's changed files via
  the diff saved at <tool-results>/bocajj2xx.txt (JSON metadata first, then the unified diff; may be
  truncated at 60KB) … Existing helpers (requireGuest, guardPage, entries.ts, errors.ts, http.ts) are in
  the working tree under src/lib."
```

The agent came back without having seen the code. The reviewer then built a source-only diff and
sent the agent a second request:

```text
TEXT: The security agent got a truncated diff and couldn't see any code, so I'll give it the full source
      diff and run it again.
> Bash: git diff origin/main...pr-23 -- src test > <scratchpad>/pr23-src.diff
> SendMessage → security-reviewer: "Re-run the PR #23 security review with the full source diff:
  <scratchpad>/pr23-src.diff (3215 lines, all of src/ and test/, origin/main...pr-23). Read it in chunks. …"
```

**4. The Stop hook took over a read-only session.** When the reviewer's turn ended while the
sub-agent was still running, the project's Stop hook ran `npm test` and sent back two failures in a
file the PR does not touch:

```text
Stop hook feedback:
npm test failed. Fix the failing tests before stopping (never by weakening or skipping a test):
 ❯ |unit| src/lib/auth/password.test.ts (3 tests | 2 failed) 12918ms
       × salts each hash, so the same password hashes differently 5112ms
       × verifies the right password and rejects a wrong one 5011ms
TestTimeoutError: Test timed out in 5000ms.
```

```text
TEXT: I haven't edited anything in this session; it's a read-only review. These failures are 5 s timeouts on
      bcrypt hashing, which looks like CPU contention. I'll re-run the file on its own to check.
> Bash: npx vitest run --project unit src/lib/auth/password.test.ts 2>&1 | tail -8
   ERROR: This Bash command contains multiple operations. The following part requires approval: …
```

Two reviews and their sub-agents were running at the same time, so bcrypt hashing slowed past the
5 s test limit. Run on its own later, `npm test` passed 265 of 265 tests in 5.6 s. The reviewer was right not to touch the test, but the hook still cost it a turn,
and its summary to the human opened with a paragraph about the failure.

**5. Draft and stop.** The reviewer read the changed files from the PR head with `git show pr-23:…`,
checked each sub-agent finding against the code, drafted the review, and stopped:

```text
**Verdict: Approve.** I found no blocking problems, plus 4 non-blocking items. All 8 CI checks pass, all 16
acceptance criteria have tests, and the red commits change only tests while the green commits change only code.
… The PR is still a draft, so when you approve, the skill posts it as `--comment` rather than `--approve` …
Tell me what to change, or say "post" and I'll post it as a comment, since the PR is a draft.
```

## The posted findings

| Letter | Finding (all non-blocking)                                                                                                                    | Checked at the PR head |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| L      | `actions.ts:23`, `:50`, `page.tsx:27`: `restaurantTimeZone()` runs before `requireGuest`, so a missing setting gives a visitor a 500, not 401 | Yes                    |
| A      | `guest.ts:123`: `guestStatus` loads the whole day's queue on every 5 s refresh                                                                | Yes                    |
| R      | `time-zone.ts:13`: the error message repeats the raw `RESTAURANT_TIME_ZONE` value                                                             | Yes                    |
| R      | `guest.ts:188`: the compare-and-set updates by `id` only; ownership is checked once in the lookup at `:167`                                   | Yes                    |

## What this run showed about v1

- **Worked:** C.L.E.A.R. format, a file and line for every finding, a suggested fix for each, correct
  line numbers, `--comment` chosen for a draft, nothing posted before the human said so.
- **Failed:** the security sub-agent got a truncated diff (step 3); two loops and one glob were
  refused (step 2), and so was the test re-run (step 4); the first agent brief and a `Glob` relied on the working tree, which was another
  branch; the Stop hook cost a turn (step 4).
- **Missed:** v1 does not fetch earlier reviews. The human's earlier comment on this PR had said it
  would approve "after #13, `security-reviewer`, and the VoiceOver check". The v1 review neither
  closed nor carried the VoiceOver item.

Each of these is a row in the [CHANGELOG](../../../.claude/skills/review-pr/CHANGELOG.md).
