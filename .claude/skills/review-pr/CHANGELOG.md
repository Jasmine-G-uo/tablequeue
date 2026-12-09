# `/review-pr` changelog

v1 is kept word for word in [`v1.md`](v1.md). The evidence for each change is in the HW5 records in
`docs/hw5/char-lv/`: the two v1 runs ([task 1, PR #23](../../../docs/hw5/char-lv/task-1-review-pr-23.md),
[task 2, PR #27](../../../docs/hw5/char-lv/task-2-review-pr-27.md)) and the v2 run on the same PR as
task 1 ([v2 run, PR #23](../../../docs/hw5/char-lv/task-3-v2-review-pr-23.md)).

## v2

v1 got the review itself right in both tasks. Both drafts followed the C.L.E.A.R. format, every
finding had a file, a line, and a suggested fix, all nine line references in the two posted
reviews were correct when checked against the PR head, nothing was posted before the human said
so, and the skill picked `--comment` on its own for a draft PR (#23) and for a PR the human wrote
(#27). The problems were in how it gathered its input. Those cost turns, gave the security
sub-agent a broken input once, and made the review ignore what was already on the PR. v2 changes
those parts and keeps the rest unchanged: the C.L.E.A.R. table, the repository checklist, the
verdict rules, the review shape, and the human gate.

### Gathering the input

| Change                                                                                                                                                                         | Why (evidence)                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The full diff, without the lockfile, is saved once with `git diff … --output=<scratchpad>/pr-N.diff` and read in parts. Never truncate output with `head` / `head -c`          | Task 1: v1 says to pass the security sub-agent "the diff text". On a 68-commit PR the reviewer ran `gh pr diff 23 \| head -c 60000`, and the agent got only the JSON header and the top of the diff. The reviewer wrote that the agent "got a truncated diff and couldn't see any code", and had to build a source diff and re-run the agent through `SendMessage` |
| The security sub-agent gets the diff file's path, the PR number, and a warning that the working tree is another branch                                                         | Same run: the first brief told the agent that helpers "are in the working tree under `src/lib`", but the working tree was `chore/13-claude-quality-tools`, not the PR. The agent has only `Read, Grep, Glob`, so it cannot fetch the PR itself                                                                                                                     |
| Changed files are read at the PR head with `git show pr-N:<path>` and searched with `git grep -n … pr-N`. `Read`, `Grep`, and `Glob` are only for files the PR does not change | Task 1 ran a `Glob` for PR-only paths against the working tree, which is another branch. Task 2 read the right files only because the checkout happened to be the PR's own branch. v1 said "read every changed file in full" without saying from where                                                                                                             |
| TDD history comes from one command, `git log --reverse --name-only --format='--- %h %s' origin/<base>..pr-N`. A new rule: one command per call, no shell loops or `$(…)`       | Three calls were refused before they ran, one or more in each task, with "A variable in this command can't be checked before it runs". All three were `for` loops, because v1 step 5 asked for `git show --name-only <sha>` once per commit, and #23 has 68 commits. Task 1 found the one-command form only after two refusals                                     |
| `git fetch … pr-N` is checked against `headRefOid` with `git rev-parse`, and the review starts with "Reviewed at `<sha>`"                                                      | A re-review has to know which commit the last review saw. Not a failure seen in v1: a cheap guard that makes the "earlier reviews" step below work. Both v1 runs fetched the right head                                                                                                                                                                            |
| `allowed-tools` adds `Bash(git grep:*)` and `Bash(git rev-parse:*)`. `gh pr review` is still not pre-approved, so posting always needs the human                               | Needed for the two changes above. Task 1 tried `git grep` with a shell glob, and that call was refused                                                                                                                                                                                                                                                             |

### Earlier reviews

| Change                                                                                                                                                                                                                                         | Why (evidence)                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Step 1 fetches `reviews`, `comments`, `reviewDecision`, `state`, and `headRefOid`. A new step lists every earlier review (partner, human, CI AI review), the commit it saw, and anything it left pending                                       | v1's `gh pr view` fields had no reviews or comments. Task 2 needed an extra call to see them. Task 1 never looked: the human's earlier review of #23 had said it would approve "after #13, `security-reviewer`, and the VoiceOver check", and the v1 review neither closed nor carried the VoiceOver item |
| A finding an earlier review already raised is not presented as new: "fixed" in one line, or kept as "(still open from <reviewer>'s review of <sha>)", or "checked and agree" for a CI AI finding. The draft has a line on what the review adds | Task 2 posted the `import.meta.url` entry-point finding (`format-edited-file.mjs:62`, `stop-run-tests.mjs:89`, with the `pathToFileURL` fix) as its own. The CI AI review had posted the same finding, with the same lines and the same fix, two days earlier                                             |

### Hooks and posting

| Change                                                                                                                                                                                                | Why (evidence)                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A Stop-hook test failure in this read-only session gets one line in the summary to the human and is not investigated, re-run, or fixed. It goes into the review only if the failing test is in the PR | In both tasks the project Stop hook (#13) ran `npm test` when the reviewer finished. Two bcrypt tests in `src/lib/auth/password.test.ts`, a file neither PR touches, timed out at 5 s because two reviews and their sub-agents were running at once. The hook sent the failure back, so each reviewer took an extra turn (34 s on #23), tried to re-run the test (refused), and wrote a paragraph about it in its summary |
| `--comment` also for a merged or closed PR                                                                                                                                                            | Added while choosing task 2's PR, when a merged PR (#24) was one of the candidates. v1 had no rule for it. Exercised in task 4, where v2 planned `--comment` for the merged #24                                                                                                                                                                                                                                           |

### Not changed, on purpose

- **The human gate.** Both v1 runs stopped with a draft and posted nothing. In this HW the human
  had already approved posting both reviews in the task itself, and the drafts were posted
  unchanged after their line references were checked. v2 still waits.
- **No hook changes.** The Stop-hook noise belongs to the hook as well: a hook that skips when
  the session changed no file would remove it for every read-only session. That is a change to
  #13's hook, with its own tests, so it is listed as a follow-up in the retrospective, not done
  inside a skill.

**Status:** v2 was run twice, headless. On PR #23, the same PR as task 1, it saw that the head was
the commit already reviewed, listed what was still open (including the VoiceOver item v1 had
dropped), and stopped instead of repeating the review
([task 3](../../../docs/hw5/char-lv/task-3-v2-review-pr-23.md)). On PR #24, a merged PR it had not
seen, it went through every step: 17 turns, no refused calls, the full diff in one file for the
sub-agent, and a review that starts from the human's earlier approval
([task 4](../../../docs/hw5/char-lv/task-4-v2-review-pr-24.md)).

**For v3:** on a merged PR, `origin/<base>...pr-N` is empty because the base already contains the
head. In task 4 the reviewer worked this out and diffed against the merge commit's first parent;
v3 should say so.

## v1

Added in #13 (PR #27): a C.L.E.A.R. review of one pull request against its issue's acceptance
criteria, with the `security-reviewer` sub-agent for Risk, posted only after the human confirms.
