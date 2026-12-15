// @ts-check
// Mutation testing for the queue domain (#35): `npm run test:mutation`.
// See docs/claude/testing.md ("Mutation testing") and docs/mutation-report.md.

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
const config = {
  testRunner: "vitest",
  // The Vitest runner has no project option, so a dedicated config runs only the queue unit
  // tests; the integration project (and its PostgreSQL globalSetup) never loads.
  vitest: { configFile: "vitest.stryker.config.mts" },
  mutate: ["src/lib/queue/**/*.ts", "!src/lib/queue/**/*.test.ts"],
  // Stryker copies the project into .stryker-tmp/ without reading .gitignore; keep secrets and
  // local tool state out of that copy (the queue tests need none of it).
  // Build output, coverage, and earlier reports are not needed either.
  // A secret-bearing path added to .gitignore must be added here too.
  ignorePatterns: [
    ".env*",
    ".vercel",
    "*.pem",
    ".claude",
    ".playwright-mcp",
    "/.next",
    "/coverage",
    "/reports",
  ],
  coverageAnalysis: "perTest",
  reporters: ["clear-text", "progress", "html", "json"],
  clearTextReporter: { reportTests: false, logTests: false },
  // Remove the sandbox even after a failed run, so lint and typecheck never see its copies.
  cleanTempDir: "always",
  thresholds: { high: 97, low: 95, break: 95 },
};

export default config;
