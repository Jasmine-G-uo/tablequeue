import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const URL_WITH_PASSWORD =
  "postgresql://owner:s3cret-pw@ep-prod-123-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require";

let pool: Pool | undefined;

async function freshPool(): Promise<Pool> {
  vi.resetModules();
  const { getPool } = await import("./pool");
  pool = getPool();
  return pool;
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", URL_WITH_PASSWORD);
});

afterEach(async () => {
  await pool?.end();
  pool = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getPool", () => {
  it("uses a short idle timeout and a small pool behind the PgBouncer URL", async () => {
    const created = await freshPool();

    expect(created.options.idleTimeoutMillis).toBe(5000);
    expect(created.options.max).toBe(5);
  });

  it("asks pg for verify-full when Neon's URL says sslmode=require", async () => {
    const created = await freshPool();

    expect(created.options.connectionString).toBe(
      URL_WITH_PASSWORD.replace("sslmode=require", "sslmode=verify-full"),
    );
  });

  it("logs an idle-client error by message only, never the connection string or password", async () => {
    const created = await freshPool();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    created.emit("error", new Error("Connection terminated unexpectedly"));

    expect(logged).toHaveBeenCalledTimes(1);
    const line = logged.mock.calls[0].map(String).join(" ");
    expect(line).toContain("Connection terminated unexpectedly");
    expect(line).not.toContain("s3cret-pw");
    expect(line).not.toContain(URL_WITH_PASSWORD);
  });
});
