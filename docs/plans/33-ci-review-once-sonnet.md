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

`actionlint` is not installed locally. Syntax is checked with `gh workflow view` after the
push, which costs nothing.
