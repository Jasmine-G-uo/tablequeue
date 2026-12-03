# #13 Claude Code quality tools: review skill, hooks, security agent, AI review

- Issue: #13 · Branch: `chore/13-claude-quality-tools` from `main` (`0f7b14d`)
- Requirements: Project 3 Custom Skills, Hooks, Agents, Writer/Reviewer + C.L.E.A.R., CI AI
  review, Security gates

## Explore findings

### What the repository has today

- `.claude/settings.json`: permission allow and deny rules plus the superpowers plugin. No
  `hooks` block yet.
- `.claude/skills/tdd-issue/`: one project skill (v2). Its frontmatter uses `name`,
  `description`, `disable-model-invocation: true`, and `argument-hint`; the body reads
  `$ARGUMENTS`. `/review-pr` follows the same shape.
- No `.claude/agents/` directory and no `.github/workflows/` file other than `ci.yml`.
- `ci.yml`: six jobs on every pull request (lint, typecheck, unit + coverage, integration on
  PostgreSQL, build, `npm audit`), `permissions: contents: read`, throwaway env values only.
- Tests: Vitest's `unit` project already includes `scripts/**/*.test.ts` and excludes
  `scripts/**/*.integration.test.ts` (added in #16). Hook scripts placed under `scripts/hooks/`
  are therefore tested by `npm test` with no config change.
- `.prettierignore` lists `AGENTS.md`, `package-lock.json`, `next-env.d.ts`, `public`, `.next`,
  `node_modules`, and `coverage`. Prettier skips an ignored file even when it is named on the
  command line, so a format hook keeps `AGENTS.md` byte-identical (AD-8).
- `docs/claude/security.md` has the OWASP table, the Definition of Done security criteria, the
  secrets-detection gate, preview databases, and the three guardrail layers. It names no
  security sub-agent yet.
- `CLAUDE.md` "How we work" names `/tdd-issue` and the MCP guide; it does not mention hooks,
  `/review-pr`, or a security agent.

### C.L.E.A.R. as the course defines it

The issue says the skill must spell out each letter "as defined in the course materials". The
definition is on the slide "The C.L.E.A.R. Framework" in the Week 11 deck, _Claude Code
Extensibility_ (johnguerra.co/lectures/aiCoding_fall2026/11_Claude_Code_Extensibility), which
calls it "a structured approach to reviewing AI-generated code". One question per letter, and the
follow-up slide "C.L.E.A.R. in Practice" adds the typical AI failure for each:

| Letter | Stands for   | Question                                                           | Typical AI failure                           |
| ------ | ------------ | ------------------------------------------------------------------ | -------------------------------------------- |
| C      | Context      | Does the change fit the project's architecture and conventions?    | Invents its own conventions                  |
| L      | Logic        | Is the business logic correct, and are edge cases handled?         | Handles only the happy path                  |
| E      | Evidence     | Are there tests, and do they actually verify the behavior?         | Tests that pass but verify nothing           |
| A      | Architecture | Does it follow established patterns? Does it add new dependencies? | Adds unnecessary libraries                   |
| R      | Risk         | Security issues, performance concerns, data exposure?              | More security issues than human-written code |

The deck gives no output format for a C.L.E.A.R. review and no approve / request-changes rule;
the issue supplies those (one comment, five headings, ending with approve or request changes).
The Week 13 deck places AI review as a layer on top of the deterministic gates, not a
replacement, and warns that an AI reviewer can be steered by text in the diff.

### Claude Code formats (checked against the current documentation)

Sources: code.claude.com/docs/en/hooks, sub-agents, skills, github-actions, and the
`anthropics/claude-code-action` `action.yml`.

- **PostToolUse hook:** a `hooks.PostToolUse` entry with `"matcher": "Edit|Write"` and a
  `command`. The hook receives JSON on stdin; for Edit and Write, `tool_input.file_path` is the
  absolute path. `$CLAUDE_PROJECT_DIR` is exported to the hook. A non-zero exit other than 2 is a
  non-blocking error shown to the user.
- **Stop hook:** stdin JSON includes `stop_hook_active` (true when a Stop hook already made Claude
  continue this turn) and `cwd`. Printing `{"decision":"block","reason":"…"}` on exit 0 keeps
  Claude working and sends it the reason; printing `{"systemMessage":"…"}` with no `decision`
  lets it stop and shows the message. Command hooks time out after 600 s by default (`timeout`
  in seconds). Claude Code also caps consecutive Stop-hook continuations at 8, but our own
  `stop_hook_active` check is the guard the issue asks for.
- **Trust:** an interactive session runs project hooks only after the folder's workspace-trust
  dialog is accepted; `claude -p` treats the folder as trusted.
- **Subagents:** `.claude/agents/<name>.md` with required `name` and `description`; `tools` is a
  comma-separated list, and leaving it out inherits every tool. `tools` takes plain tool names
  (no `Bash(…)` patterns), so a read-only agent lists `Read, Grep, Glob` and no Bash, Edit, or
  Write. `model: inherit` uses the caller's model.
- **Skills:** frontmatter `name`, `description`, `argument-hint`, `disable-model-invocation`, and
  `allowed-tools`; `$ARGUMENTS` is substituted.
- **claude-code-action:** `anthropics/claude-code-action@v1`, authenticated with
  `anthropic_api_key` or `claude_code_oauth_token`. `prompt` runs it as an automated job (without
  it, it waits for `@claude` mentions). `claude_args` passes CLI flags such as `--allowedTools`
  and `--max-turns`. GitHub withholds secrets from fork pull requests, and `secrets` cannot appear
  in a job-level `if`, so a missing secret is detected in a step that copies it to an env var and
  sets an output; the review step runs only when that output is true.

### Tooling in this checkout

- Node 24, `jq` is not guaranteed on every machine, and Prettier comes from `node_modules`. Hook
  scripts are therefore plain Node (`.mjs`), like `scripts/migrate.mjs`, so they need nothing
  beyond the repo's own dependencies.
- `tsconfig.json` has `allowJs`, and `scripts/migrate.test.ts` imports `./migrate.mjs`, so a
  `.test.ts` next to a hook script can import its exported functions and is typechecked.

### Risks found while exploring

- **The Stop hook runs on every turn.** `npm test` (about 300 unit tests) adds seconds to each
  stop, including turns that changed nothing. The issue asks for every turn, so that cost is
  accepted; the hook keeps its output short.
- **AI review can be steered** by text in the diff or the PR body (Week 13). The CI reviewer gets
  read-only tools plus `gh pr comment`, never write access to the code, and its comment is advice;
  branch protection and the human review still decide.
- **Fork pull requests have no secrets.** The workflow skips them and any run without a secret,
  and says so in the job summary instead of failing.
