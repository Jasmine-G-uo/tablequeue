# #25 Lockfile entries without resolved/integrity

## Explore

**What is missing.** On `main` (`b658aba`), 453 of the 582 entries under `packages` in
`package-lock.json` have neither `resolved` nor `integrity` (431 of them `dev`). There are no
`link` entries. An entry looks like this:

```json
"node_modules/@adobe/css-tools": { "version": "4.5.0", "dev": true, "license": "MIT" }
```

**When it happened.** Counting the missing fields at every commit on `main` that touches the
lockfile:

| Commit    | Change                                                     | Entries | Missing |
| --------- | ---------------------------------------------------------- | ------: | ------: |
| `ce3f2d0` | scaffold Next.js app (local npm 11.6.1)                    |     556 |       0 |
| `cc83081` | fix(ci): regenerate lockfile with CI's npm version (#1)    |     558 |     454 |
| `196a246` | chore(db): add pg pool, migration runner, …                |     582 |     454 |
| `3e4ceb9` | chore(deps): bump cross-spawn to 7.1.2 (#21)               |     582 |     453 |
| `9039809` | test(db): [red] pool releases idle clients on Vercel (#16) |     600 |     454 |
| `cfd0584` | refactor(db): drop @vercel/functions (#16)                 |     582 |     454 |
| `a82c2a4` | Merge origin/main into chore/16-deploy (#16)               |     582 |     453 |

All of it comes from `cc83081`, which removed 455 `resolved` lines and added 3. Later commits only
added entries, and those have both fields.

**Which entries kept the fields.** In `cc83081` every platform binary for darwin-arm64 (the
author's machine) lost them, and every binary for other platforms kept them. So did the
`@emnapi/*` packages that the commit added. Later additions (`pg`, `next-auth`, the `cross-spawn`
bump) have them too. The entries without fields are exactly the packages that were already
installed in `node_modules` when the lockfile was written.

**Reproduction** (in a scratch folder, `--ignore-scripts`): `ce3f2d0`'s `package.json` and
lockfile, `npx npm@11.6.1 install`, then remove `package-lock.json` and run
`npx npm@11.19.1 install` with `node_modules` still there. Result: 560 entries, 461 without either
field, and 446 of them are the same entries as in `cc83081`. The rest are the platform swap: this
machine is darwin-x64, so here the x64 binaries lose the fields and the arm64 ones keep them.

**Cause, in npm 11.19.1's source** (`@npmcli/arborist` 9.9.1):

1. With no `package-lock.json`, `buildIdealTree` starts from the actual tree in `node_modules`
   (`build-ideal-tree.js` L311–329). Since npm 7, an installed package's `package.json` has no
   `_resolved` or `_integrity`, so those nodes have neither. (A valid hidden lockfile,
   `node_modules/.package-lock.json`, would have supplied them; the result shows it was not used.)
2. The same code then marks the tree as a current-format lockfile, "so that we don't try to
   ancient lockfile reload it" (L326). That skips `#inflateAncientLockfile` (L743), the only step
   that fetches metadata from the registry for entries already in the tree.
3. Only packages npm had to fetch, because they were not installed, got the two fields.

**Why it has stayed broken.** With a v3 lockfile, npm never fills the fields in again:

- `npx npm@11.19.1 install` with the lockfile kept and an empty `node_modules` installs every
  package as `name@version` (`reify.js` L735–750) and writes the lockfile back byte-identical:
  still 453 missing.
- `--package-lock-only` also leaves 453 missing, and adds 6 nested entries under
  `@tailwindcss/oxide-wasm32-wasi` (its bundled dependencies).
- `resolved` is written only from `node.resolved` (`shrinkwrap.js` L282–290). That is set when a
  node is built from a fetched manifest, which happens only when an edge is re-resolved by range.
  `integrity` is taken from the package's `_integrity` (`pkgMetaKeys`, L85–105).

**What this costs today.** For those 453 entries, `npm ci` downloads `name@version` from the
registry and has nothing in the lockfile to check the tarball against. A08's "lockfile committed;
CI installs with `npm ci`" pins their versions but not their content. `npx npm@11.19.1 audit
signatures` already passes on `main` (479 installed packages with verified registry signatures),
because it checks the registry's signatures, not the lockfile.

**Ways to regenerate, tried in scratch copies of `main`:**

| Attempt                                                                    | Missing after | Versions moved      | Other changes                      |
| -------------------------------------------------------------------------- | ------------: | ------------------- | ---------------------------------- |
| Fresh resolve (no lockfile, no `node_modules`)                             |             0 | 114 changed, −7, +3 | many                               |
| `"lockfileVersion": 1` in the input → npm's "old lockfile" fix-up          | resolved: 453 | none                | drops `license` (582), `libc` (48) |
| Same, with `--before=<now>` (pacote then fetches full metadata)            | resolved: 453 | none                | `deprecated` added to `eslint`     |
| Same, then `resolved` from the registry's `dist.tarball`, then npm rewrite |             0 | none                | `deprecated` added to `eslint`     |

The fix-up runs only when the loaded lockfile's original version is below 2
(`build-ideal-tree.js` L746). It fetches every entry's manifest by exact `name@version`, so no
version can move. Without `before` it fetches abbreviated manifests (`fullMetadata: false`, L799),
which have no `license` or `libc`, and losing `libc` would change which Linux binaries are
installable. With `before` set, pacote fetches full manifests (`pacote/lib/fetcher.js` L79). The
fix-up assigns `node.package` (L802) but never `node.resolved`, so `resolved` stays missing.

In the last attempt, a script read `dist.tarball` and `dist.integrity` for each `name@version` from
the registry. It required `dist.integrity` to equal the `integrity` npm had just written (it did,
453 of 453) and set `resolved` to `dist.tarball`. That is the same URL `npm ci` downloads today.
`npx npm@11.19.1 install` then rewrote the file in its own key order. A second `install` and an
`npm ci` left it byte-identical, and `audit signatures` verified all 479 packages.

**Open PRs that change the lockfile.** #39 (fast-check) adds 2 entries and #40 (Stryker) adds 170.
All of them have both fields, and neither PR touches the 453. Both are approved and not merged.
If this branch regenerates first, each later merge of `main` brings a lockfile conflict. Our rule
(take `main`'s version and run `npm install`) then throws the restored fields away, so the
regeneration would have to be redone on top of them.

## Plan

Decided with the Product Owner (char-lv) on 2026-12-09.

**Timing: after #39 and #40.** Both are approved. Regenerating before they merge would mean
redoing it, so this branch waits. Once both are in `main`, merge `main` into this branch (taking
`main`'s lockfile on conflict, though nothing here changes it yet) and regenerate once over the
merged lockfile.

**Method: npm's fix-up for `integrity`, the registry's tarball URL for `resolved`.** Every step
that writes the lockfile is `npx npm@11.19.1`, except step 3. It runs in a clean scratch folder
holding only copies of `package.json` and `package-lock.json`, so the worktree's `node_modules`
cannot feed the tree. `--ignore-scripts` there is safe: it changes nothing in the lockfile
(`hasInstallScript` comes from the manifest).

1. Save `main`'s lockfile as the "before" copy, outside the repo.
2. In the scratch copy, change `"lockfileVersion": 3` to `1` (the input only; npm writes v3
   back), then run `npx npm@11.19.1 install --before=<now> --ignore-scripts`. npm prints
   "old lockfile … one-time fix-up" and writes `integrity` for every entry from the full
   manifest of its exact `name@version`.
3. `node fill-resolved.mjs package-lock.json` (below). For each entry still without `resolved`,
   it reads `dist.tarball` and `dist.integrity` for `name@version` from the registry. If
   `dist.integrity` differs from npm's `integrity` it stops without writing; otherwise it sets
   `resolved` to `dist.tarball`.
4. `npx npm@11.19.1 install --ignore-scripts` rewrites the file in npm's own format. A second run
   must leave it byte-identical.
5. Copy the result over `package-lock.json` in the worktree. Then `npx npm@11.19.1 install` must
   leave it unchanged, `npx npm@11.19.1 ci` must pass, and `npx npm@11.19.1 audit signatures`
   must verify every package.
6. `node lockcheck.mjs <before> package-lock.json` (below) must report 0 missing,
   `0 added, 0 removed, 0 changed`, and only registry metadata among the other fields (today
   just `eslint: deprecated`). A version change, or any other field, is a stop.

**Acceptance checks.**

| Criterion                     | Check                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Both fields on every entry | `node -e 'const p=require("./package-lock.json").packages;console.log(Object.entries(p).filter(([k,v])=>k&&!v.link&&!(v.resolved&&v.integrity)).length,"missing")'` prints `0 missing` |
| 2. No version moves           | `lockcheck.mjs` before/after; `git diff --stat main` lists only `package-lock.json` and this plan                                                                                      |
| 3. npm 11.19.1, signatures    | steps 2–5; `npx npm@11.19.1 audit signatures` exit 0                                                                                                                                   |
| 4. Self-check and CI          | `npm run lint`, `format:check`, `typecheck`, `test`, `test:integration` (local Postgres from `docker-compose.yml`), `build`; CI green on the PR                                        |

**Commit.** `chore(deps): restore resolved and integrity on every lockfile entry (#25)`, staging
`package-lock.json` by name, with the `lockcheck.mjs` output and the `audit signatures` summary
in the body. The same output goes into a "Result" section here, in its own `docs` commit.

**Not in scope.** `package.json`, `workflow.md`, and CI stay unchanged (criterion 2). Two
follow-ups to suggest in the PR: a `workflow.md` line ("never delete `package-lock.json` while
`node_modules` is installed: npm rebuilds it from `node_modules` without `resolved` or
`integrity`"), and a CI step that fails when an entry lacks either field.

### Scripts

Both live outside the repo. They are recorded here so the reviewer can rerun them.

`lockcheck.mjs`:

```js
// node lockcheck.mjs <lockfile> [<lockfile-after>]
// One file: count entries under "packages" (root and links excluded) missing resolved/integrity.
// Two files: also compare the path -> version list, and list every other field that changed.
// Exit 1 if the last file has a missing field or if the path -> version lists differ.
import { readFileSync } from "node:fs";

const entries = (f) =>
  new Map(
    Object.entries(JSON.parse(readFileSync(f, "utf8")).packages).filter(
      ([k, v]) => k !== "" && !v.link,
    ),
  );
const missing = (f, e) => {
  const noRes = [...e.values()].filter((v) => !v.resolved).length;
  const noInt = [...e.values()].filter((v) => !v.integrity).length;
  console.log(`${f}: ${e.size} entries, ${noRes} missing resolved, ${noInt} missing integrity`);
  return noRes + noInt;
};

const [a, b] = process.argv.slice(2);
const before = entries(a);
let bad = missing(a, before);
if (b) {
  const after = entries(b);
  bad = missing(b, after);
  const added = [...after.keys()].filter((k) => !before.has(k));
  const removed = [...before.keys()].filter((k) => !after.has(k));
  const moved = [...before.keys()].filter(
    (k) => after.has(k) && before.get(k).version !== after.get(k).version,
  );
  console.log(
    `path -> version: ${added.length} added, ${removed.length} removed, ${moved.length} changed`,
  );
  for (const k of added) console.log(`  + ${k}@${after.get(k).version}`);
  for (const k of removed) console.log(`  - ${k}@${before.get(k).version}`);
  for (const k of moved)
    console.log(`  ~ ${k} ${before.get(k).version} -> ${after.get(k).version}`);
  bad += added.length + removed.length + moved.length;

  const other = [];
  for (const [k, x] of before) {
    const y = after.get(k);
    if (!y) continue;
    const fields = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(
      (f) => f !== "resolved" && f !== "integrity" && JSON.stringify(x[f]) !== JSON.stringify(y[f]),
    );
    if (fields.length) other.push(`  * ${k}: ${fields.join(", ")}`);
  }
  console.log(`other fields changed in ${other.length} entries`);
  for (const line of other) console.log(line);
}
process.exit(bad ? 1 : 0);
```

`fill-resolved.mjs`:

```js
// node fill-resolved.mjs <package-lock.json>
// For each entry with integrity but no resolved, read dist.tarball and dist.integrity for
// name@version from the registry, require dist.integrity to equal the lockfile's integrity
// (which npm's fix-up wrote), and set resolved to dist.tarball. Any mismatch aborts.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
const lock = JSON.parse(readFileSync(file, "utf8"));
const todo = Object.entries(lock.packages).filter(([k, v]) => k && !v.link && !v.resolved);
const nameOf = (k, v) => v.name ?? k.slice(k.lastIndexOf("node_modules/") + "node_modules/".length);
let i = 0;
let mismatches = 0;
async function worker() {
  while (i < todo.length) {
    const [k, v] = todo[i++];
    const url = `https://registry.npmjs.org/${nameOf(k, v)}/${v.version}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const { dist } = await res.json();
    if (!v.integrity || dist.integrity !== v.integrity) {
      mismatches++;
      console.error(`integrity mismatch: ${k}`);
      continue;
    }
    v.resolved = dist.tarball;
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
if (mismatches) {
  console.error(`${mismatches} mismatches; file not written`);
  process.exit(1);
}
writeFileSync(file, JSON.stringify(lock, null, 2) + "\n");
console.log(`resolved set on ${todo.length} entries; dist.integrity matched on all ${todo.length}`);
```

## Result

Regenerated on 2026-12-14 over `main` at `80bbd4d` (after #39 and #40), following the plan's
steps 1–6 with `--before=2026-12-14T22:34:07Z`.

**The starting point had grown.** `main`'s lockfile had 761 entries, 459 of them without either
field. The 6 new ones were added in `ef3c0d1` (#40's merge of `main`). They are the bundled
dependencies of `@tailwindcss/oxide-wasm32-wasi` (`"inBundle": true`), the same 6 that
`--package-lock-only` adds.

**Before and after** (`lockcheck.mjs`, `before` = `main`'s lockfile at `80bbd4d`):

```text
before-80bbd4d.lock.json: 761 entries, 459 missing resolved, 459 missing integrity
package-lock.json: 761 entries, 0 missing resolved, 0 missing integrity
path -> version: 0 added, 0 removed, 0 changed
other fields changed in 1 entries
  * node_modules/eslint: deprecated
```

- Step 2 (npm's fix-up) wrote `integrity` on all 761 entries. Step 3 set `resolved` on 459, and
  the registry's `dist.integrity` matched npm's on all 459.
- Step 4: a second `npx npm@11.19.1 install` left the file byte-identical.
- Step 5, in the worktree: `npx npm@11.19.1 install` and `npx npm@11.19.1 ci` left it unchanged.
  `npx npm@11.19.1 audit signatures`: "652 packages have verified registry signatures" (exit 0).
- The criterion 1 one-liner prints `0 missing`.
- `git diff --numstat main -- package-lock.json`: `919 0`. Only lines were added: 459 × 2 fields
  plus the `deprecated` line on `eslint`, which the registry now carries for 9.39.5.

**The 6 bundled entries.** npm's fix-up gave them `integrity` and the script gave them `resolved`,
both their own registry tarball's (checked like the rest). npm kept both through the rewrites and
`npm ci`. npm installs bundled packages from the parent's tarball, and only on wasm32, so it never
fetches these URLs. They are unused but correct. This meets criterion 1 as written ("every
non-link entry").

**Checks** (`AUTH_SECRET`, `DATABASE_URL` and `TEST_DATABASE_URL` as in CI, against the local
Postgres on port 5433):

| Check                      | Result                                    |
| -------------------------- | ----------------------------------------- |
| `npm run lint`             | pass                                      |
| `npm run format:check`     | pass                                      |
| `npm run typecheck`        | pass                                      |
| `npm test`                 | 25 files, 405 tests passed                |
| `npm run test:integration` | 6 files, 72 tests passed                  |
| `npm run build`            | compiled                                  |
| `npm run test:mutation`    | mutation score 97.50 (break threshold 95) |

CI on the PR is still to come.
