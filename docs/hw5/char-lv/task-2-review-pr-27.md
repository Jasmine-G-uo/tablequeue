# Task 2: `/review-pr` v1 on PR #27 (Claude Code quality tools, #13)

Curated session log. Local paths are shortened and people are named by role.

| What          | Value                                                                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull request  | [#27](https://github.com/Jasmine-G-uo/tablequeue/pull/27), `chore/13-claude-quality-tools`, ready, 15 commits, head `dba98d4`                                                                                     |
| Why this PR   | It adds `/review-pr` itself. The human wrote it, so it also tests the skill's "the human is the author" path                                                                                                      |
| Skill version | v1, from the same checkout, which here was the PR's own branch                                                                                                                                                    |
| How it ran    | Headless, `claude -p "/review-pr 27" --output-format stream-json --verbose --allowedTools Agent Task`, at the same time as task 1                                                                                 |
| Result        | 13 turns, 87 s. Draft verdict **Approve**, 5 non-blocking findings                                                                                                                                                |
| Posted        | As a comment review, because the human is the author (GitHub refuses a self-approval): [review 6207966034](https://github.com/Jasmine-G-uo/tablequeue/pull/27#pullrequestreview-6207966034), 2026-12-06 03:07 UTC |
| Screenshot    | [review-02-pr27-v1-posted.png](screenshots/review-02-pr27-v1-posted.png)                                                                                                                                          |

As in task 1, posting was approved in advance, the line references were checked against
`pr-27` before posting (all correct), and the draft was posted unchanged.

## What happened, step by step

**1. Gather.** Same first call as task 1, including `gh pr diff 27 | head -c 60000`. This diff was
small enough to fit.

**2. Earlier reviews needed an extra call.** v1's `gh pr view` fields have no reviews or comments,
so the reviewer asked for them separately, inside a loop that was refused:

```text
> Bash: gh pr view 27 --json comments,reviews --jq '…'; for c in 4d0d6ae ad8864b 036add1 50deb8a 2d98f63 50d855a;
        do git show --name-only --format='%h %s' $c; done
   ERROR: A variable in this command can't be checked before it runs
> Bash: gh pr view 27 --json comments,reviews --jq '[.comments[]|{…}], [.reviews[]|{…}]'; git …
```

**3. The working tree happened to be right.** The changed files were read with `Read` from the
working tree, for example `scripts/hooks/format-edited-file.mjs`. That was the PR head only because
this checkout was on the PR's own branch. In task 1 it was not.

**4. The Stop hook, again.** The reviewer's turn ended while `security-reviewer` was running in the
background, and the hook sent back the same two bcrypt timeouts in `src/lib/auth/password.test.ts`.
The reviewer tried to re-run the file (refused) and opened its summary with a paragraph about it:

```text
**About the Stop hook failure:** two bcrypt tests in `src/lib/auth/password.test.ts` timed out at 5000 ms.
That file isn't part of PR #27. … I left the test as it is, because this review session is read-only and
raising the timeout to get green would weaken a test.
```

**5. Draft and stop.**

```text
**Summary:** the verdict is **Approve**, with no blocking items and 5 non-blocking ones. CI is green. …
Your account (char-lv) wrote this PR, so posting would use `--comment`; GitHub won't let you approve your own PR.
Tell me what to change, or say "post" and I'll post it with `--comment`.
```

## The posted findings

| Letter | Finding (all non-blocking)                                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C      | PR body: still says `Refs #13`, but the CI comment it was waiting for is now posted. Change it to `Closes #13`                                                                                   |
| L      | `format-edited-file.mjs:62`, `stop-run-tests.mjs:89`: the entry-point check compares `import.meta.url` with an unencoded `file://` path, so the hooks silently do nothing in a path with a space |
| R      | `claude-review.yml:44-47`: `actions/checkout` keeps the job token in `.git/config` while the reviewer has `Read`; add `persist-credentials: false`                                               |
| R      | `claude-review.yml:76`: `Bash(gh pr comment:*)` lets a steered reviewer comment anywhere; narrow it to this PR's number                                                                          |
| R      | `claude-review.yml:8,26`: under `pull_request`, the job runs with the PR head's enabled plugins and the review secret                                                                            |

## What this run showed about v1

- **Worked:** the format, correct line numbers, three new workflow-hardening findings from the
  security sub-agent, and `--comment` chosen on its own for the human's own PR.
- **Repeated earlier work:** the `import.meta.url` finding, with the same two lines and the same
  `pathToFileURL` fix, had already been posted by the CI `Automated C.L.E.A.R. review` on this PR
  two days earlier. The v1 review presented it as its own, because v1 has no step for earlier
  reviews.
- **Failed:** one loop refused, and the Stop hook again (its test re-run was refused too).

Each of these is a row in the [CHANGELOG](../../../.claude/skills/review-pr/CHANGELOG.md).
