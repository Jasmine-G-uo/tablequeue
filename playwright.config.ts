import { defineConfig, devices } from "@playwright/test";

// End-to-end test of the guest and staff flow (#17) against the built app (`npm run build` first).
// The server gets the environment of the command that runs Playwright: DATABASE_URL, AUTH_SECRET,
// RESTAURANT_TIME_ZONE and AUTH_TRUST_HOST for the app, STAFF_EMAIL and STAFF_PASSWORD for the
// test (the seeded staff account). See docs/plans/17-e2e.md.

// Always localhost: `next start` runs with NODE_ENV=production, so Auth.js sets Secure and
// __Secure- cookies, which Chromium accepts over plain http only on localhost.
const baseURL = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  // Two 15 s waits on the guest page's 5 s poller plus a bcrypt registration and a bcrypt sign-in.
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  // A retry could hide a flaky failure.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // The built app, never `next dev`, and never a server that is already running (another
    // worktree's dev server could point at another database).
    command: "npm run start -- --port 3100",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
