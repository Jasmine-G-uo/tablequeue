// Vitest config for Stryker only (stryker.config.mjs): the queue domain's unit tests, without
// the projects of vitest.config.mts, so the integration globalSetup can never run.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": srcDir },
  },
  test: {
    environment: "node",
    include: ["src/lib/queue/**/*.test.ts"],
    exclude: ["**/*.integration.test.ts"],
  },
});
