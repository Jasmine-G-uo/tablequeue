# /tdd-issue: expected first-run pass (pin instead of red)

Read from `SKILL.md` step 2.4, when a criterion's new test passes on its first run and the plan
lists that criterion as an expected first-run pass with its mutants.

1. For each mutant the plan lists, change the code in the working tree only, run the criterion's
   test (with `--repeats=9` for race tests), and keep the failing lines.
2. Restore the file with `git checkout -- <file>` and confirm with `git status` that only test
   files are changed and the test passes again.
3. A mutant that survives (the test still passes) is a stop.
4. Commit the test alone, without `[red]`: `test(<scope>): pin <behavior>, passes on first run (#n)`.
   The body says why it already passes and quotes each mutant and its failure. Go on to the next
   criterion; there is no green step.
