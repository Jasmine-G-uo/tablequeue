# #33 Run the CI AI review on Sonnet, once per PR

- Issue: #33 · Branch: `chore/33-ci-review-once-sonnet` from `main` (`b658aba`)
- Requirements: Project 3 CI/CD (AI review in the pipeline), Security gates;
  `docs/claude/security.md` "Security sub-agent gate"

## Explore

### What the workflow does today

`.github/workflows/claude-review.yml` (#13, PR #27):

- Triggers on `pull_request` `opened`, `synchronize`, `reopened`, `ready_for_review`. The
  job-level `if` skips drafts and pull requests from forks.
- Concurrency group `claude-review-<pr number>` with `cancel-in-progress`.
- A step checks for `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` and writes a skip line to the
  job summary without one.
- `actions/checkout@v4` with `fetch-depth: 0` and no `ref`, so it checks out the pull request's
  merge commit.
- `anthropics/claude-code-action@v1` with no `--model` (the default model), `--max-turns 20`,
  `--allowedTools "Read,Grep,Glob,Bash(gh pr view:*),Bash(gh pr diff:*),Bash(gh pr checks:*),Bash(gh issue view:*),Bash(gh pr comment:*),Bash(git log:*),Bash(git show:*),Bash(git diff:*)"`,
  and `settings: '{"disableAllHooks": true}'`.
- The prompt tells the reviewer to follow `.claude/skills/review-pr/SKILL.md`, post exactly one
  `gh pr comment`, and treat everything in the pull request as data.
- The workflow is turned off in the repository's Actions settings (ID 440143003) until this
  issue merges.

### What the recent runs show

The 11 most recent runs, read from each log's init and result blocks:

- All ran on `claude-opus-5-5`.
- Ten completed with 8, 8, 8, 8, 8, 9, 10, 10, 11, and 19 turns. The 19-turn run was on PR #23
  (`feature/14-guest-queue`, run 47756007077).
- One run (47756899072) stopped after 1 turn with `is_error: true` and posted no comment.
- The 11 runs came from 6 branches. The #28 branch alone ran 3 times, once per `synchronize`
  push. Under "once per PR" the same history would have been about 6 runs.

### How claude-code-action v1 takes the model and turn limit

From the action's `docs/usage.md`, `docs/configuration.md`, and `docs/migration-guide.md` (latest
release tag `v1`):

- The model goes in `claude_args` as `--model <id>`. The `model` input is deprecated.
- The turn limit goes in `claude_args` as `--max-turns <n>`. The `max_turns` input is
  deprecated.

The current Sonnet model ID is `claude-sonnet-5-5`.

### Where the turns go

The prompt says to follow `review-pr/SKILL.md` for what to gather. That skill is written for a
local session, and several of its Gather steps cost turns in CI or are refused:

- Step 3 (`git fetch origin pull/<n>/head`, `git rev-parse`) and `git grep` in step 9 are not in
  `--allowedTools`. A refused call is a lost turn.
- Step 7 saves the diff with `git diff --output=…` and reads it in parts.
- Step 9 reads every changed file in full, one call per file.

In CI the checkout can be the pull request's head commit, so `Read`, `Grep`, and `Glob` already
see the pull request's files. One `gh pr diff` call replaces steps 3 and 7.

### workflow_dispatch

- On `workflow_dispatch`, `github.event.pull_request` is empty. The current job-level `if`
  (`head.repo.full_name == github.repository`) is false, so the job would be skipped.
- `actions/checkout` without a `ref` would check out the dispatched ref (a branch or `main`),
  not the pull request.
- GitHub's docs say a `workflow_dispatch` workflow must be on the default branch. `main`'s copy
  of `claude-review.yml` has no `workflow_dispatch` yet, so a dispatch with `--ref <branch>`
  before merge may be refused. This is tested in the trigger proof and recorded either way.
- Only users with write access can dispatch a workflow.

### Where the review is documented

- `CLAUDE.md` "How we work": "CI adds an advisory AI review comment (`claude-review.yml`)."
- `docs/claude/security.md` "Security sub-agent gate": the last paragraph names the CI review
  as advisory and steerable.
- `docs/claude/workflow.md` steps 6 (CI) and 7 (Review) do not mention it.
- `docs/plans/13-claude-quality-tools.md` records the original design. It is a historical
  record and stays unchanged.

### Tooling

`actionlint` is not installed locally. It runs from its pinned Docker image
(`rhysd/actionlint:1.7.12`) before the push. `gh workflow view` after the push only shows the
pushed file; it does not validate it.

### What the action restores from the base branch

The action's `docs/security.md` ("Which files come from the base branch on pull requests"): on
an event that names a pull request, the action restores `.claude/`, `.mcp.json`, `CLAUDE.md`,
`AGENTS.md`, and a few other paths from the base branch before Claude starts, and keeps the PR's
versions under `.claude-pr/`. `workflow_dispatch` does not name a pull request, so a dispatched
run on the PR's head checkout loads the PR's own `CLAUDE.md` and `.claude/settings.json`. Only
people with write access can dispatch, fork PRs are skipped, and the comment stays advisory.

## Plan

### Files

| File                                  | Change                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `.github/workflows/claude-review.yml` | Triggers, dispatch input, PR lookup step, head checkout, `--model`, `--max-turns 15`, Gather instructions |
| `docs/claude/security.md`             | When the CI review runs, on which model, how to request another, and why                                  |
| `CLAUDE.md`                           | The `claude-review.yml` line: once per PR, Sonnet, how to request another                                 |
| `docs/claude/workflow.md`             | Step 6: the AI review runs once; how to request another after significant changes                         |
| this file                             | Verification record and run links                                                                         |

### Workflow shape

```yaml
on:
  pull_request:
    types: [opened, ready_for_review]
  workflow_dispatch:
    inputs:
      pr_number:
        description: Pull request number to review
        required: true
        type: number

concurrency:
  group: claude-review-${{ github.event.pull_request.number || inputs.pr_number }}
  cancel-in-progress: true

# permissions unchanged: contents: read, pull-requests: write, issues: read

jobs:
  review:
    if: >-
      github.event_name == 'workflow_dispatch' ||
      (github.event.pull_request.draft == false &&
       github.event.pull_request.head.repo.full_name == github.repository)
    steps:
      - name: Check for a review secret # unchanged
        id: secret

      - name: Find the pull request
        id: pr
        if: steps.secret.outputs.available == 'true'
        env:
          GH_TOKEN: ${{ github.token }}
          PR_NUMBER: ${{ github.event.pull_request.number || inputs.pr_number }}
        run: |
          info=$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" \
            --json number,state,isDraft,isCrossRepository,headRefOid \
            --jq '[.number, .state, .isDraft, .isCrossRepository, .headRefOid] | @tsv')
          if [ -z "$info" ]; then
            echo "::error::No pull request #$PR_NUMBER in $GITHUB_REPOSITORY."
            exit 1
          fi
          IFS=$'\t' read -r number state is_draft is_fork head_sha <<< "$info"
          if [ "$state" != "OPEN" ]; then
            echo "review=false" >> "$GITHUB_OUTPUT"
            echo "AI review skipped: pull request #$number is not open ($state)." >> "$GITHUB_STEP_SUMMARY"
          elif [ "$is_draft" = "true" ]; then
            echo "review=false" >> "$GITHUB_OUTPUT"
            echo "AI review skipped: pull request #$number is a draft. Request a review again once it is ready." >> "$GITHUB_STEP_SUMMARY"
          elif [ "$is_fork" = "true" ]; then
            echo "review=false" >> "$GITHUB_OUTPUT"
            echo "AI review skipped: pull request #$number is from a fork." >> "$GITHUB_STEP_SUMMARY"
          else
            { echo "review=true"; echo "number=$number"; echo "head_sha=$head_sha"; } >> "$GITHUB_OUTPUT"
          fi

      - uses: actions/checkout@v4
        if: steps.pr.outputs.review == 'true'
        with:
          ref: ${{ steps.pr.outputs.head_sha }}
          fetch-depth: 0
          persist-credentials: false

      - name: Restore Claude config from the base branch (dispatch) # added after the partner review
        if: steps.pr.outputs.review == 'true' && github.event_name == 'workflow_dispatch'
        # deletes the action's SENSITIVE_PATHS, fetches the base ref, then
        # `git checkout <base sha> -- <path>` for each path that exists on base

      - uses: anthropics/claude-code-action@v1
        if: steps.pr.outputs.review == 'true'
        with:
          # tokens and settings unchanged
          prompt: |
            Review pull request #${{ steps.pr.outputs.number }} in ${{ github.repository }}.
            # … existing text, plus the Gather block below …
          claude_args: >-
            --model claude-sonnet-5-5
            --max-turns 15
            --allowedTools "<unchanged>"
```

Gather block added to the prompt's list of CI differences:

```text
- Keep the review short. This checkout is the pull request's head commit, so Read, Grep, and
  Glob see its files. Instead of Gather steps 3, 7, and 9:
  1. `gh pr view <n> --json …` (step 1) and `gh issue view` for the linked issue (step 5).
  2. Read the diff with one `gh pr diff <n> --exclude package-lock.json` call.
  3. `git log --reverse --name-only --format='--- %h %s' origin/<base>..HEAD` (step 8).
  4. Open only the files the review needs.
  Post the comment before any optional reading (`gh pr checks`, more files).
```

### Decisions

| Topic            | Decision                                                                                                                                                                                                                                                                                                                                            | Why                                                                                                                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model            | `--model claude-sonnet-5-5` in `claude_args`                                                                                                                                                                                                                                                                                                        | The action's v1 docs; the `model` input is deprecated. Sonnet is enough for an advisory comment, and the partner's `/review-pr` stays the real review.                                                                                                                  |
| Triggers         | `opened` and `ready_for_review`; `synchronize` and `reopened` removed                                                                                                                                                                                                                                                                               | One review per pull request. On the recorded history this cuts 11 runs to about 6.                                                                                                                                                                                      |
| On-demand review | `workflow_dispatch` with a required `pr_number` (`type: number`)                                                                                                                                                                                                                                                                                    | A person asks for another review after significant changes, or retries a run that failed without a comment (run 47756899072).                                                                                                                                           |
| Finding the PR   | One `gh pr view` step for both triggers: number, state, draft, fork, head SHA. An empty result fails the step; a PR that is not `OPEN` is skipped with a summary line                                                                                                                                                                               | The dispatch event has no pull request payload. One path for both triggers keeps the skip lines and outputs the same. The job-level `if` still skips drafts and forks on `pull_request` before any step runs. A dispatch can name a closed or merged PR.                |
| Input handling   | `pr_number` reaches the shell only through `env:` and is quoted; the prompt uses the number `gh pr view` returned                                                                                                                                                                                                                                   | No `${{ }}` inside `run:`, so no script injection. `type: number` rejects anything else at dispatch time.                                                                                                                                                               |
| Checkout         | `ref:` the PR's head SHA, only after the draft and fork checks pass                                                                                                                                                                                                                                                                                 | Dispatch would otherwise check out `main`. The head commit is what the reviewer should read (the skill reviews the PR head), and fork code is never checked out.                                                                                                        |
| Turn limit       | `--max-turns 15`                                                                                                                                                                                                                                                                                                                                    | The cap is a ceiling: the typical runs stopped at 8–11 on their own. A run cut at the cap posts nothing and wastes its turns. 15 leaves headroom over 11, and with the Gather block a PR #23-sized review should fit. 12 would have cut 1 run in 10.                    |
| Gather block     | The prompt replaces skill steps 3, 7, and 9 with one `gh pr diff <n> --exclude package-lock.json` and reads only the files needed                                                                                                                                                                                                                   | Step 3's `git fetch` and `git rev-parse` are not allowed in CI, so each attempt is a lost turn. `--exclude package-lock.json` keeps step 7's lockfile exclusion (#34 and #35 change the lockfile). The head checkout makes reading files from the working tree correct. |
| Unchanged        | Advisory wording, the one-comment rule, the prompt-injection paragraph, `--allowedTools`, permissions, `disableAllHooks`, the secret check, `timeout-minutes: 15`                                                                                                                                                                                   | Criterion 5.                                                                                                                                                                                                                                                            |
| Docs             | `security.md`: when it runs, on which model, `gh workflow run claude-review.yml -f pr_number=<n>` for another review, the reason, and one line that a dispatched run reads the PR's own `CLAUDE.md` and `.claude/` (the action restores them from the base branch only on pull request events). `CLAUDE.md` and `workflow.md` step 6: one line each | Criteria 7 and 8. Reason, in the issue's words: keep the advisory review short and run it only when it adds information; the deterministic gates stay the real gate.                                                                                                    |

### Build order

No app code changes, so there is no red/green cycle. Self-check (`lint`, `format:check`,
`typecheck`, `npm test`) before each commit.

1. `docs(explore)`: this file's Explore section (done).
2. `docs(plan)`: this Plan section.
3. `chore(ci)`: `claude-review.yml`.
4. `docs(claude)`: `security.md`, `CLAUDE.md`, `workflow.md`.
5. `actionlint` (Docker image `rhysd/actionlint:1.7.12`) on the workflow, then push while the
   workflow is still disabled.
6. Trigger proof (below).
7. `docs(plan)`: verification record with the runs from proof steps 1–3 and this PR's Sonnet
   turn count. This is the push in proof step 4; step 4's own result goes in the PR body.

### Trigger proof

Only step 3 calls the model.

1. The owner re-enables the workflow in Actions settings, then the PR is opened **as a draft**.
   Expect its `opened` run to be skipped.
2. While the PR is a draft: `gh workflow run claude-review.yml --ref chore/33-ci-review-once-sonnet -f pr_number=<n>`.
   Expect the draft line in the job summary and no model call. If GitHub refuses the dispatch
   before merge, record the refusal here and prove dispatch with the first dispatched run after
   merge.
3. `gh pr ready <n>`. Expect one run whose init line shows `"model": "claude-sonnet-5-5"`, its
   `num_turns`, and one advisory comment. The PR is not toggled back to draft.
4. Push the verification record. `gh run list --workflow claude-review.yml --commit <sha>` is
   empty while `ci.yml` has a run for the same SHA. This result goes in the PR body
   (criterion 6), not in a further push.
5. If the merge is not immediate, the owner disables the workflow again until it is. No pushes
   to other PR branches while it is enabled before merge: their merge refs still use `main`'s
   old file. After merge the workflow stays enabled.

### Verification

| Criterion                     | Check                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1 Model                       | `claude_args` in the YAML; the init line of the proof step 3 run                                                         |
| 2 Triggers                    | `on:` in the YAML; proof steps 1, 3, and 4                                                                               |
| 3 Dispatch                    | The YAML (lookup step, `env:`, head checkout, concurrency group); proof step 2, or the first dispatched run after merge  |
| 4 Turn limit and Gather block | The YAML; the turn counts above; `num_turns` of the proof step 3 run                                                     |
| 5 Unchanged                   | `git diff main -- .github/workflows/claude-review.yml` shows no change to tools, permissions, or the injection paragraph |
| 6 PR body                     | The PR body links the runs from proof steps 1–4                                                                          |
| 7 and 8 Docs                  | The diffs of `security.md`, `CLAUDE.md`, and `workflow.md`                                                               |

## Verification record

PR #37. The workflow was turned on just before the PR was opened (2026-12-07 05:58 UTC).

| Proof step                 | Run                                                                                | Result                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Opened as a draft        | [47760243876](https://github.com/Jasmine-G-uo/tablequeue/actions/runs/47760243876) | `pull_request`, job skipped by the job-level `if`; no model call                                                                                                                                            |
| 2 Dispatched while a draft | [47760270973](https://github.com/Jasmine-G-uo/tablequeue/actions/runs/47760270973) | `workflow_dispatch` accepted before merge (`--ref` the branch). "Find the pull request" succeeded, checkout and the action were skipped (draft line in the job summary); no model call                      |
| 3 `gh pr ready 37`         | [47760317358](https://github.com/Jasmine-G-uo/tablequeue/actions/runs/47760317358) | `ready_for_review`, init line `"model": "claude-sonnet-5-5"`, `num_turns` 9, `is_error` false, one advisory comment ([comment](https://github.com/Jasmine-G-uo/tablequeue/pull/37#issuecomment-7473332013)) |
| 4 Push of this record      | (none expected)                                                                    | Recorded in the PR body                                                                                                                                                                                     |

This PR's own Sonnet review took 9 turns, inside the 8–11 range of the earlier Opus runs and
under the limit of 15. Its one blocking item was the PR body's unfilled proof placeholders,
filled after this push.

### Partner review items (approved at `8450a43`)

The partner approved with three non-blocking items. The owner asked for all three in this PR, so
no follow-up issue is needed before the workflow is turned back on.

1. **The plan's checkout snippet lacked `persist-credentials: false`.** Added to the snippet
   above, together with the new restore step, so the plan matches the workflow.
2. **A later step added without the `review` guard would run for fork PRs on dispatch.** A comment
   above "Find the pull request" says every later step must be gated on
   `steps.pr.outputs.review == 'true'`.
3. **A dispatched run loaded the PR head's own `.claude/`, `CLAUDE.md`, and `AGENTS.md` while the
   secret was set.**
   - The lookup also returns `baseRefName` and `baseRefOid`.
   - A new step runs on `workflow_dispatch` only, right after the checkout and before the action.
     It deletes the action's own `SENSITIVE_PATHS` list (`.claude`, `.mcp.json`, `.claude.json`,
     `.gitmodules`, `.ripgreprc`, `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.husky`), checks
     the base ref name and that the base SHA is 40 hex characters, fetches the base ref, checks
     that the base commit is present, and runs
     `git --attr-source=<base sha> checkout <base sha> -- <path>` for each path that exists on
     base. A path missing on base stays deleted.
   - `--attr-source` (git 2.42+; the `ubuntu-24.04` runner image has git 2.56.1) makes git write
     the files with the base tree's `.gitattributes`. Without it, the head's root `.gitattributes`
     and an added `.claude/.gitattributes` would still apply and could rewrite the base copies
     (CRLF, UTF-16LE), so Claude might fail to read the base settings. On an older git the option
     is an error, which stops the run.
   - "Base" is the pull request's own base branch, as in the action. A nested `CLAUDE.md` is not
     restored, as in the action; the prompt treats every file in the checkout as data.
   - Any failure fails the step, and the action step (implicit `success()`) then does not run.
   - The fetch has no credentials (`persist-credentials: false`); it works because the repository
     is public. In a private repository it would fail, which stops the run before the action.
   - Unchanged: the `pull_request` path, the model, the turn limit, the tools, and the triggers.
   - The prompt now says both kinds of run see the base copies, and `security.md` says the same
     instead of "a dispatched run does not".

Proof for item 3, without running the workflow (it stays disabled):

- `actionlint` 1.7.12 (Docker image `rhysd/actionlint:1.7.12`, with its bundled shellcheck 0.11.0)
  reports no errors on both workflows.
- A local simulation extracts the restore step's `run:` script from the workflow YAML with
  `js-yaml` and runs it with `bash -e` and git 2.47.2 (Docker image `alpine/git:v2.47.2`) in a
  scratch clone. The clone is detached at a head commit
  that changes `.claude/settings.json` (allows `Bash(*)` and turns on project MCP servers) and
  `CLAUDE.md`, and adds `.claude/extra.json` and `.mcp.json`. After the head was pushed, `main`
  moved on by one commit.
  - Case 1: `.claude/settings.json`, `.claude/skills/review-pr/SKILL.md`, `CLAUDE.md`, and
    `AGENTS.md` equal the looked-up base commit's copies (not the newer `main`),
    `.claude/extra.json` and `.mcp.json` are gone, `HEAD` and a non-config file are unchanged,
    and `git show HEAD:.claude/settings.json` still shows the head version. PASS.
  - Case 2: a base SHA that is not in the clone fails the step
    (`fatal: Not a valid object name …^{commit}`), and every config path stays deleted. PASS.
  - Case 3: an invalid base ref name fails the step before anything is deleted. PASS.
  - Case 4: a base SHA that is not 40 hex characters (`HEAD`) fails the step before anything is
    deleted. PASS.
  - Case 5: the head also adds `.gitattributes` (`CLAUDE.md eol=crlf`) and
    `.claude/.gitattributes` (`settings.json working-tree-encoding=UTF-16LE`). The restored files
    are byte-identical to the base blobs, and `.claude/.gitattributes` is gone. PASS. The same
    script without `--attr-source` (a mutant) writes `CLAUDE.md` with CRLF and `settings.json` as
    UTF-16LE, and the case catches it.

Reviews of the delta before push:

- A C.L.E.A.R. review (`/review-pr` procedure, a separate agent that did not write the change)
  approved with two non-blocking items, and the `security-reviewer` agent found nothing blocking
  and five non-blocking items. Both raised the head's `.gitattributes` applying to the restored
  files; fixed with `--attr-source` (case 5).
- Also fixed: the base SHA is checked for shape (case 4); the comment and `security.md` say
  "before the action step, the only later step that receives the review secret" (the secret check
  step also receives it, before the checkout); `security.md` says "the pull request's base
  branch", that the guarantee holds for the workflow file on `main` (a `pull_request` run or a
  dispatch with `--ref <branch>` runs that branch's copy), and that a nested `CLAUDE.md` is not
  restored.
- Left as is: the fetch is redundant after `fetch-depth: 0` but harmless; the restored files stay
  staged, which does not affect `git show HEAD:<path>`.
