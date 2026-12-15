import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));
const serverOnlyStub = fileURLToPath(new URL("./test/stubs/server-only.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": srcDir, "server-only": serverOnlyStub },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          // `npm run test:coverage` runs both projects in one run: unit first, then integration,
          // so the two projects' bcrypt-heavy tests don't compete for CPU (#17).
          sequence: { groupOrder: 0 },
          // Domain and server code run in node. Component tests opt in to the DOM with
          // a `// @vitest-environment jsdom` comment at the top of the file.
          environment: "node",
          include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
          exclude: ["src/**/*.integration.test.{ts,tsx}", "scripts/**/*.integration.test.ts"],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          sequence: { groupOrder: 1 },
          environment: "node",
          include: ["src/**/*.integration.test.{ts,tsx}", "scripts/**/*.integration.test.ts"],
          // Migrates TEST_DATABASE_URL (from .env.local locally, from the workflow env in CI).
          globalSetup: ["./test/integration-global-setup.ts"],
          // Test files share one database, so run them one at a time.
          fileParallelism: false,
        },
      },
    ],
    coverage: {
      // `npm run test:coverage` runs both projects, so this is one report for unit + integration.
      provider: "v8",
      include: ["src/lib/**"],
      exclude: ["src/**/*.test.{ts,tsx}"],
      reporter: ["text", "html", "lcov"],
      thresholds: {
        // Per-module thresholds are added here as modules land.
        // Queue domain (#3): course minimum is 70%; we gate at 90% (docs/claude/testing.md).
        "src/lib/queue/**": { lines: 90, functions: 90, branches: 90, statements: 90 },
        // Auth (issue #2): the files covered by unit tests. config.ts, users.ts, throttle.ts, and
        // authenticate.ts run against PostgreSQL in the integration project, counted since #17.
        "src/lib/auth/{validation,password,guards}.ts": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        // Whole modules on the merged unit + integration report (#17, course minimum 70%). Each glob
        // is checked on its own files, so the 90% lines for the unit-tested files still apply.
        "src/lib/auth/**": { lines: 80, functions: 80, branches: 80, statements: 80 },
        "src/lib/queue-service/**": { lines: 80, functions: 80, branches: 80, statements: 80 },
        // Queue service (#9): the unit-tested files. entries.ts runs against PostgreSQL in the
        // integration project, counted since #17.
        "src/lib/queue-service/{service-day,http}.ts": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        // Restaurant time zone (#14, criterion 1): unit-tested; #15 imports it too.
        "src/lib/queue-service/time-zone.ts": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        // Guest page helpers (#14): the status ring's fill.
        "src/lib/guest-ui/ring-progress.ts": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        // The guest greeting's rule (#14, the owner's rule).
        "src/lib/guest-ui/greeting.ts": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
      },
    },
  },
});
