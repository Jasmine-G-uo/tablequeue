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
