# TableQueue

A digital waitlist for one small restaurant. Guests join the queue from their phone, see how many
parties are ahead of them, and cancel if their plans change. Staff see the waiting parties in
arrival order on one screen, call the next party, and mark it seated or skipped. Nobody has to ask
the host stand "how much longer?", and no party is lost, duplicated, or called twice.

## Links

- **Live app:** <https://tablequeue-ecru.vercel.app/>
- **Demo video:** <https://drive.google.com/file/d/10uNBpl5TPVqZFzraB-hO_a69PXzWAQ4W/view?usp=sharing>
- **Blog post:** <https://dev.to/jasmineguo/building-a-restaurant-waitlist-with-claude-code-rules-reviews-and-real-tests-1b2j>
- **Slides:** <https://docs.google.com/presentation/d/1cNZ8D4_KPDR7fClnSI_rG5p3QuooH2mv4DqwOw3wUuo/edit?usp=sharing>

![The guest's phone while waiting, when called, and after being seated, and the staff tablet with number 1 called](docs/img/screens.png)

_Guest screens (waiting, called, seated) and the staff screen, from a local production build with
demo data._

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL · Auth.js ·
Vitest · Vercel + Neon

## What it does

- **Guests** register with an email and password (every sign-up is a guest), join with a party
  size from 1 to 20, and get the day's next queue number. The status page shows the number, the
  parties ahead, and the status, refreshes every 5 seconds, and announces "called" to screen
  readers. A guest can leave the queue while waiting or called.
- **Staff** accounts come from a seed script, never from sign-up. The staff page lists today's
  waiting and called parties by queue number; staff call the next party, then seat or skip it.
- **Rules** (full spec in [docs/PRD.md](docs/PRD.md)): one restaurant per deployment, one active
  entry per guest, queue numbers restart at 1 each service day in the restaurant's time zone, and
  the queue number is the only ordering key. Guests can never see or change another guest's entry
  or reach staff actions.

## Architecture

```mermaid
flowchart TB
    guest(["Guest<br/>phone browser"])
    staff(["Staff<br/>tablet browser"])

    subgraph vercel["Vercel: one Next.js app"]
        direction TB
        subgraph app["src/app (pages, server actions)"]
            authui["auth pages<br/>(auth)/register, sign-in<br/>api/auth (Auth.js)"]
            guestui["guest-ui<br/>(guest)/<br/>join, status, cancel"]
            staffui["staff-ui<br/>staff/<br/>list, call next, seat, skip"]
        end
        subgraph lib["src/lib"]
            auth["auth<br/>hashing, throttling,<br/>requireGuest / requireStaff"]
            service["queue-service<br/>transactions, compare-and-set,<br/>ownership from the session"]
            domain["queue-domain<br/>pure rules, no I/O"]
            db["db<br/>pg pool"]
        end
    end

    neon[("Neon PostgreSQL<br/>production branch,<br/>one preview branch per PR")]
    repo(["GitHub repository"])
    ci["GitHub Actions CI<br/>lint, typecheck, tests + coverage,<br/>build, audit, E2E"]
    build["Vercel build<br/>db:migrate, then next build"]

    guest --> authui
    staff --> authui
    guest --> guestui
    staff --> staffui
    guestui --> service
    staffui --> service
    app --> auth
    app -->|"getPool()"| db
    service --> domain
    service --> db
    auth --> db
    db -->|"DATABASE_URL (pooled)"| neon
    build -->|"DATABASE_URL_UNPOOLED (direct)"| neon
    repo -.->|"every pull request"| ci
    repo -.->|"preview per pull request,<br/>production from main"| build
```

- **queue-domain** (`src/lib/queue/`) holds every queue rule as pure functions (numbering,
  ordering, parties ahead, call-next selection, the state machine). It imports nothing from the
  other modules, so it is built test-first with fast unit tests.
- **queue-service** (`src/lib/queue-service/`) wraps those rules in PostgreSQL transactions. The
  database enforces concurrency: a per-day counter row for numbers, a partial unique index for
  one active entry per guest, compare-and-set for every transition, and `FOR UPDATE SKIP LOCKED`
  for call next.
- **auth** (`src/lib/auth/`) is Auth.js Credentials with bcrypt hashes, sign-in throttling, and
  `requireGuest` / `requireStaff`, which every server action and route handler calls.
- **db** (`src/lib/db/`, `db/migrations/`) is the `pg` pool and the SQL migrations.

Module boundaries and the reasons behind them: [docs/plan.md](docs/plan.md) §2 and
[docs/claude/architecture.md](docs/claude/architecture.md).

## Run it locally

You need Node 24 (`.nvmrc`) and Docker.

```bash
nvm use                       # Node 24
npm ci
docker compose up -d          # PostgreSQL 17 on localhost:5433, plus a tablequeue_test database
cp .env.example .env.local    # then set AUTH_SECRET: openssl rand -base64 32
npm run db:migrate            # applies db/migrations to DATABASE_URL
npm run db:seed-staff         # staff account from STAFF_EMAIL / STAFF_PASSWORD in .env.local
npm run dev                   # http://localhost:3000
```

- `.env.example` lists every variable with a local default and a comment. The defaults point at
  the Docker database (`tablequeue` for the app, `tablequeue_test` for tests); only
  `AUTH_SECRET` needs a value. Never commit `.env.local`.
- The database listens on host port **5433**, so it does not clash with a PostgreSQL already
  on port 5432. `docker compose down` stops it; `docker compose down -v` also deletes its data.
- Register at `/register` to use the guest side. Sign in at `/sign-in` with the seeded staff
  account to run the queue at `/staff`.

### Tests

```bash
npm test                  # unit project (no database)
npm run test:integration  # integration project, against TEST_DATABASE_URL
npm run test:coverage     # both projects, one coverage report, fails below the thresholds
npm run build && npm run test:e2e   # Playwright: guest joins, staff calls and seats, guest sees it
```

Integration tests migrate the test database themselves and truncate its tables between tests, so
never point `TEST_DATABASE_URL` at data you want to keep. Coverage counts `src/lib/**`; the
thresholds are in `vitest.config.mts`: 90% for the queue domain and the unit-tested auth and
queue-service files, 80% for auth and queue-service as whole modules. Testing rules:
[docs/claude/testing.md](docs/claude/testing.md).

The end-to-end test (`e2e/`) starts the built app with `next start` on `localhost:3100`. Give it a
database of its own (it expects no other party waiting today, so not the dev database) and export
the variables in the shell: Playwright does not read `.env.local`, and shell values win over it
for `next start` and the scripts.

```bash
npx playwright install chromium   # once
docker exec <db container> psql -U tablequeue -d tablequeue -c "CREATE DATABASE tablequeue_e2e"
export DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue_e2e
export STAFF_EMAIL=staff-e2e@example.com STAFF_PASSWORD=<8+ characters>
npm run db:migrate && npm run db:seed-staff && npm run build && npm run test:e2e
```

`AUTH_SECRET`, `RESTAURANT_TIME_ZONE`, and `AUTH_TRUST_HOST` come from `.env.local`. CI does the
same in the "E2E (Playwright)" job.

## Scripts

| Command                    | What it does                                                                  |
| -------------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`              | Start the dev server on port 3000                                             |
| `npm run build`            | Production build (`next build`)                                               |
| `npm start`                | Serve the production build                                                    |
| `npm run lint`             | ESLint                                                                        |
| `npm run format`           | Prettier, write                                                               |
| `npm run format:check`     | Prettier, check only                                                          |
| `npm run typecheck`        | `next typegen && tsc --noEmit`                                                |
| `npm test`                 | Unit tests (Vitest `unit` project)                                            |
| `npm run test:watch`       | Unit tests in watch mode                                                      |
| `npm run test:integration` | Integration tests against PostgreSQL (Vitest `integration` project)           |
| `npm run test:coverage`    | Unit + integration tests with one v8 coverage report over `src/lib` and gates |
| `npm run test:mutation`    | Stryker mutation testing of `src/lib/queue` (break 95)                        |
| `npm run test:e2e`         | Playwright guest and staff flow against the built app (`next start`)          |
| `npm run db:migrate`       | Apply `db/migrations` to `DATABASE_URL` (reads `.env.local`)                  |
| `npm run db:seed-staff`    | Create or update the staff account from `STAFF_EMAIL` / `STAFF_PASSWORD`      |
| `npm run vercel-build`     | What Vercel runs: `db:migrate`, then `build`                                  |

Mutation score: 97.50 (156 of 160 mutants killed; the 4 survivors are equivalent). Details and
equivalent mutants: [docs/mutation-report.md](docs/mutation-report.md).

## Deployment

Vercel deploys production from `main` to <https://tablequeue-ecru.vercel.app/> and a preview for
every pull request. Each build first migrates its own Neon database through the direct
`DATABASE_URL_UNPOOLED` URL, then runs `next build`; the app connects through the pooled
`DATABASE_URL`. Production uses Neon's production branch; each preview gets its own
`preview/<branch>` copy, and a guard stops a preview build that would migrate production. A failed
migration fails the deploy. Details: [docs/plans/16-deploy.md](docs/plans/16-deploy.md).

## How we work

- Product spec: [docs/PRD.md](docs/PRD.md) · architecture and delivery plan:
  [docs/plan.md](docs/plan.md)
- Team workflow, TDD rules, and security rules: [docs/claude/](docs/claude/) (imported by
  [CLAUDE.md](CLAUDE.md))
- How AI agents were directed (decision log and session logs):
  [docs/process/ai-collaboration-jasmine-g-uo.md](docs/process/ai-collaboration-jasmine-g-uo.md)
- Every change starts from a GitHub issue, gets a plan in [docs/plans/](docs/plans/), is built
  test-first on its own branch, and merges after green CI and the partner's review.
- CI (GitHub Actions) runs on every pull request: ESLint and Prettier, typecheck, unit and
  integration tests with one coverage report and its thresholds (against a PostgreSQL service),
  the integration tests on their own, the production build, `npm audit`, and the Playwright
  end-to-end test against the built app.

## Team and license

Built by Jiaying ([@Jasmine-G-uo](https://github.com/Jasmine-G-uo)) and Chengling
([@char-lv](https://github.com/char-lv)) for CS6983 AI Coding, Project 3, at Northeastern
University. Released under the [MIT License](LICENSE).
