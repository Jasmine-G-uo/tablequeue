import { describe, expect, it } from "vitest";
import { migrationTarget } from "./migrate.mjs";

const LOCAL = "postgres://tablequeue:tablequeue@localhost:5433/tablequeue";
const PROD_DIRECT = "postgresql://owner:s3cret-pw@ep-prod-123.us-east-1.aws.neon.tech/neondb";
const PROD_POOLED =
  "postgresql://owner:s3cret-pw@ep-prod-123-pooler.us-east-1.aws.neon.tech/neondb";
const PREVIEW_DIRECT = "postgresql://owner:s3cret-pw@ep-prev-456.us-east-1.aws.neon.tech/neondb";
const PROD_HOST = "ep-prod-123.us-east-1.aws.neon.tech";

describe("migrationTarget: which database the migrate CLI uses", () => {
  it("uses DATABASE_URL_UNPOOLED when it is set", () => {
    const target = migrationTarget({
      DATABASE_URL: PROD_POOLED,
      DATABASE_URL_UNPOOLED: PROD_DIRECT,
    });
    expect(target.url).toBe(PROD_DIRECT);
  });

  it("falls back to DATABASE_URL locally and in CI", () => {
    expect(migrationTarget({ DATABASE_URL: LOCAL }).url).toBe(LOCAL);
  });

  it("refuses to run without any database URL", () => {
    expect(() => migrationTarget({})).toThrow(/DATABASE_URL/);
  });

  it("refuses to run on Vercel without DATABASE_URL_UNPOOLED", () => {
    expect(() =>
      migrationTarget({ VERCEL: "1", VERCEL_ENV: "production", DATABASE_URL: PROD_POOLED }),
    ).toThrow(/DATABASE_URL_UNPOOLED/);
  });

  it("describes the target by host and environment, never by user or password", () => {
    const target = migrationTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: PROD_DIRECT,
    });
    expect(target.description).toBe(`migrating ${PROD_HOST} (production)`);
    expect(target.description).not.toMatch(/s3cret-pw|owner/);
  });

  it("labels a run outside Vercel as local", () => {
    expect(migrationTarget({ DATABASE_URL: LOCAL }).description).toBe(
      "migrating localhost (local)",
    );
  });
});

describe("migrationTarget: preview guard (a preview build never migrates production)", () => {
  const preview = { VERCEL: "1", VERCEL_ENV: "preview" };

  it("refuses when PRODUCTION_DATABASE_HOST is not set", () => {
    expect(() => migrationTarget({ ...preview, DATABASE_URL_UNPOOLED: PREVIEW_DIRECT })).toThrow(
      /Preview build stopped[\s\S]*PRODUCTION_DATABASE_HOST/,
    );
  });

  it("refuses when PRODUCTION_DATABASE_HOST is empty", () => {
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
        PRODUCTION_DATABASE_HOST: "  ",
      }),
    ).toThrow(/Preview build stopped/);
  });

  it("refuses when the target host is the production host", () => {
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: PROD_HOST,
      }),
    ).toThrow(/Preview build stopped[\s\S]*Redeploy/);
  });

  it("treats -pooler and letter case as the same host", () => {
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_POOLED,
        PRODUCTION_DATABASE_HOST: PROD_HOST.toUpperCase(),
      }),
    ).toThrow(/Preview build stopped/);
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: "ep-prod-123-pooler.us-east-1.aws.neon.tech",
      }),
    ).toThrow(/Preview build stopped/);
  });

  it("never names the password in the refusal", () => {
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: PROD_HOST,
      }),
    ).toThrow(expect.objectContaining({ message: expect.not.stringContaining("s3cret-pw") }));
  });

  it("allows a preview branch whose host differs from production", () => {
    const target = migrationTarget({
      ...preview,
      DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
      PRODUCTION_DATABASE_HOST: PROD_HOST,
    });
    expect(target.url).toBe(PREVIEW_DIRECT);
    expect(target.description).toBe("migrating ep-prev-456.us-east-1.aws.neon.tech (preview)");
  });

  it("does not apply to production builds", () => {
    const target = migrationTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: PROD_DIRECT,
    });
    expect(target.url).toBe(PROD_DIRECT);
  });
});
