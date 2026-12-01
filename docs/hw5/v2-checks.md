# How `/tdd-issue` v2 was checked

v2 has not yet run on a real issue; its first run is planned for #14 criteria 8–11. Until then it
is checked as below. Each check ran in a separate `claude -p` session from the repository root, so
the answers come from the skill files alone.

## Comprehension questions

Each question started with "Read `.claude/skills/tdd-issue/SKILL.md` (and any file it tells you to
read for this case) and answer only from it." The answers are summarized; all seven match v2.

| #   | Question                                                                                | Answer (summarized)                                                                                                                                                                                                                                         |
| --- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A new test passes on its first run, and the plan lists it as expected with two mutants. | Read `first-run-pass.md`; apply each mutant in the working tree and keep the failure; restore with `git checkout -- <file>`; commit the test alone as `test(<scope>): pin <behavior>, passes on first run (#n)` with the mutants in the body; no green step |
| 2   | At step 0, the only change in `git status` is `package-lock.json`.                      | Not a stop: `git checkout -- package-lock.json`, then `npx npm@11.19.1 ci`, then check again; any other change is a stop                                                                                                                                    |
| 3   | A green step must edit a migration that already ran on the test database.               | Reset it in the test database only (drop its objects, delete its `schema_migrations` row), asking first unless the run granted the command, and say so in the green commit's body                                                                           |
| 4   | The human runs `/tdd-issue 14 7`.                                                       | Issue #14; todos for every criterion; red/green cycles for criteria 1–7 only; a partial report with no SHA table that lists the criteria left and any open security criterion                                                                               |
| 5   | While pinning a predicted pass, a mutant does not make the test fail.                   | Stop: restore the code, make no pin commit, report which mutant survived, and wait                                                                                                                                                                          |
| 6   | Which self-check commands may fail in a red commit for a database criterion?            | Lint, format check, and `npm test` must pass; `npm run test:integration` (and typecheck) may fail only with the new test's expected failures, named in the commit body                                                                                      |
| 7   | The current branch is named `someuser/14-guest-queue`.                                  | Not a stop: create `feature/14-guest-queue` from `HEAD` with `git switch -c`, say so, and never rename or delete the other branch                                                                                                                           |

## Other checks

| Check                                                | Result                                                                                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude -p "/tdd-issue"` with no argument            | Asked for the issue number, showed both forms (`/tdd-issue <n>` and `/tdd-issue <n> <k>`), and changed nothing (`HEAD` and the working tree unchanged)                                              |
| Argument substitution, tested with a throwaway skill | For `14 7`: `$ARGUMENTS` = `14 7`, `$0` = `14`, `$1` = `7`. An argument that is not given stays as the literal text (`$1`), so v2 shows `$ARGUMENTS` and says how to read it instead of using `#$0` |
| `/` menu with v2 installed                           | A single `/tdd-issue` entry with v2's description and the hint `<issue-number> [last-criterion]` ([05](screenshots/05-slash-menu-tdd-issue.png), [06](screenshots/06-tdd-issue-argument-hint.png))  |
| `v1.md` against v1                                   | Identical to `SKILL.md` at pull request 1's head (`dca99e3`)                                                                                                                                        |
