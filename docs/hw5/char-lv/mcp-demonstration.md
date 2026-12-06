# MCP demonstration: Playwright drives the guest flow

The Playwright MCP server walks TableQueue's guest flow in a real Chrome window: a guest
registers, joins the queue, is called, and is seated. The read-only database MCP server
(`tablequeue-db`) checks the row behind each step. How to reproduce the setup is in
[`docs/claude/mcp.md`](../../claude/mcp.md#playwright-mcp-server). This page records what was run
and what came out.

## 1. Add the server

From the root of the `chore/28-review-pr-v2` checkout. `.mcp.json` was not edited by hand, and the
Edit tool is denied on it anyway:

```text
$ claude mcp add --scope project playwright -- npx -y @playwright/mcp@0.0.86 --isolated --output-dir .playwright-mcp
Added stdio MCP server playwright with command: npx -y @playwright/mcp@0.0.86 --isolated --output-dir .playwright-mcp to project config
File modified: <repo>/.mcp.json

$ claude mcp get playwright
playwright:
  Scope: Project config (shared via .mcp.json)
  Status: ⏸ Pending approval (run `claude` to approve)
  Type: stdio
  Command: npx
  Args: -y @playwright/mcp@0.0.86 --isolated --output-dir .playwright-mcp
```

The resulting entry in `.mcp.json`, after `npm run format`:

```json
"playwright": {
  "type": "stdio",
  "command": "npx",
  "args": ["-y", "@playwright/mcp@0.0.86", "--isolated", "--output-dir", ".playwright-mcp"],
  "env": {}
}
```

`claude mcp list` shows both project servers, `tablequeue-db` and `playwright`, as "⏸ Pending
approval" until someone starts `claude` in that folder and approves them.

## 2. Run the app

The staff side (#15) is not built yet, so the app ran from PR #23's head (`f73ef47`, guest side),
in its own worktree, against the local Docker database:

```bash
docker compose up -d
DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue node scripts/migrate.mjs   # 001–003 applied
DATABASE_URL=… AUTH_SECRET=$(openssl rand -base64 32) RESTAURANT_TIME_ZONE=America/Los_Angeles AUTH_TRUST_HOST=true npx next dev -p 3100
```

## 3. Run the flow

A headless session, with only the two MCP servers and one shell command allowed:

```bash
claude -p "<the prompt below>" \
  --mcp-config .mcp.json --strict-mcp-config \
  --settings '{"disableAllHooks": true}' \
  --allowedTools "mcp__playwright" "mcp__tablequeue-db" "Bash(docker compose exec:*)" \
  --output-format stream-json --verbose
```

`--settings '{"disableAllHooks": true}'` turns off the project hooks for this run: it changes no
code, so the Stop hook's `npm test` has nothing to check.

The prompt asked for nine steps: register at `/register`, join with party size 2, look the entry
up with `tablequeue-db`, stand in for staff "call" with one `UPDATE`, wait without reloading for
"Your table is ready.", stand in for "seat", wait for "You've been seated. Enjoy your meal.",
confirm the final row with `tablequeue-db`, and close the browser. Then it asked for a report with
the locators that worked, for #17. The staff stand-in is a compare-and-set, like the real service:

```sql
UPDATE queue_entries SET status = 'called', status_changed_at = now()
WHERE id = '<id>' AND status = 'waiting' RETURNING number, status;
```

### First attempt: the database server did not connect

```text
mcp_servers: [{name: tablequeue-db, status: failed}, {name: playwright, status: connected}]

I haven't started the walkthrough. The `tablequeue-db` MCP server failed to connect at session start
("Connection closed"), so none of its tools are available. … I didn't want to swap in another way of
reading the database without asking you.
```

The session stopped instead of reading the database another way, as the prompt required. Running
DBHub's `npx` command by hand showed the cause:
`npm error enoent Could not read package.json: … ~/.npm/_npx/<hash>/package.json`. The npx cache
entry for DBHub was half-written: `node_modules` was there, `package.json` was not. The likely
cause is two sessions starting the same server at once. After that folder was moved aside, DBHub
started and answered an MCP `initialize` request. This is now in the troubleshooting list in
`docs/claude/mcp.md`.

### Second attempt: the whole flow passed

25 turns, 78 s. Both servers connected. Each `browser_*` call returns the Playwright code it ran,
shown here as the session logged it (the password is replaced):

| #   | Tool call                                                  | Playwright code it ran / result                                                                                                                                                      |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `browser_navigate` http://localhost:3100/register          | `await page.goto('http://localhost:3100/register');` → title "Create an account · TableQueue"                                                                                        |
| 1   | `browser_fill_form` Email, Password                        | `page.getByRole('textbox', { name: 'Email' }).fill('hw5-guest-1796526906@example.test')`; Password: `<redacted>`                                                                     |
| 1   | `browser_click` "Create account"                           | `page.getByRole('button', { name: 'Create account' }).click()` → URL `/queue`                                                                                                        |
| 2   | `browser_type` "2", `browser_click` "Join the waitlist"    | `page.getByRole('textbox', { name: 'Party size' }).fill('2')`; `page.getByRole('button', { name: 'Join the waitlist' }).click()`                                                     |
| 2   | `browser_snapshot`, `browser_take_screenshot`              | heading "You're next.", "Waiting, number 1, party of 2" → [mcp-01-joined.png](screenshots/mcp-01-joined.png)                                                                         |
| 3   | `mcp__tablequeue-db__execute_sql`                          | `number=1, party_size=2, status=waiting, service_day=2026-12-05`                                                                                                                     |
| 4   | `Bash: docker compose exec -T db psql … UPDATE … 'called'` | `1 \| called`, `UPDATE 1`                                                                                                                                                            |
| 5   | `browser_wait_for` "Your table is ready." (15 s)           | `page.getByText("Your table is ready.").first().waitFor({ state: 'visible' })` → appeared about 2 s after the update, no reload → [mcp-02-called.png](screenshots/mcp-02-called.png) |
| 6   | `Bash: … UPDATE … 'seated'`                                | `1 \| seated`, `UPDATE 1`, 03:15:41 UTC                                                                                                                                              |
| 7   | `browser_wait_for` "You've been seated. Enjoy your meal."  | appeared about 4 s after the update, with the join form below it → [mcp-03-seated.png](screenshots/mcp-03-seated.png)                                                                |
| 8   | `mcp__tablequeue-db__execute_sql`                          | `status=seated, status_changed_at=2026-12-06 03:15:41.26+00`                                                                                                                         |
| 9   | `browser_close`                                            | closed                                                                                                                                                                               |

| Joined                                   | Called (no reload)                       | Seated (no reload)                       |
| ---------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| ![Joined](screenshots/mcp-01-joined.png) | ![Called](screenshots/mcp-02-called.png) | ![Seated](screenshots/mcp-03-seated.png) |

Both status changes showed up within US-03's limit ("re-fetches at least every 10 seconds"),
checked end to end in a browser instead of in a component test with a fake timer.

## 4. Locators and waits for #17

From the session's report, checked against the Playwright code each call printed:

| Purpose           | Locator                                                                |
| ----------------- | ---------------------------------------------------------------------- |
| Register email    | `page.getByLabel("Email")`                                             |
| Register password | `page.getByLabel("Password")`                                          |
| Submit            | `page.getByRole("button", { name: "Create account" })`                 |
| Join form         | `page.getByRole("heading", { name: "How many people are with you?" })` |
| Party size        | `page.getByLabel("Party size")`                                        |
| Join              | `page.getByRole("button", { name: "Join the waitlist" })`              |
| Waiting           | `page.getByText(/Waiting, number \d+, party of 2/)`                    |
| Called            | `page.getByRole("heading", { name: "Your table is ready." })`          |
| Live announcement | `page.getByRole("status")`                                             |
| Seated outcome    | `page.getByText("You've been seated. Enjoy your meal.")`               |
| Leave (not used)  | `page.getByRole("button", { name: "Leave the waitlist" })`             |

Waits: `await expect(page).toHaveURL(/\/queue$/)` after registering; then
`toBeVisible({ timeout: 15_000 })` after each staff action. Polling took 2–4 s here, the PRD allows
10 s, and 15 s leaves room on a slow CI runner. Don't hard-code "number 1" or "You're next.": they
were true only because the queue was empty that day.

## 5. What the browser found that code review did not

Both `/review-pr` runs on #23 read every changed file and approved. Walking the page found two
things they did not:

1. **The live region goes stale after seating.** In the seated state, `role="status"` still reads
   "Your table is ready. Come to the host stand and say number 1." The seated outcome is a plain
   paragraph outside the region. US-03 requires announcing only the "called" change, but PRD §6.4
   says status changes are announced to screen readers. The #17 test should assert the region's
   text after seating either way.
2. **A Next.js dev error on every render of `/queue`:** `Route "/queue": Next.js encountered the
unstable value crypto.getRandomValues() while prerendering`. The page works, but the dev
   overlay shows "1 Issue" (visible in the screenshots).

Neither is posted on #23 yet; that is the human's call.

## What this enabled that was not possible before

Before this, Claude could read the guest UI's code and run its component tests, but could not
see the page. With the Playwright server it ran the real app the way a guest does, watched the
page update itself, and read the accessibility tree the #17 test will select on. With the
database server next to it, every UI step was matched with the row behind it in the same
session, without a throwaway script.
