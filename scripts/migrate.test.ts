import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { MIGRATION_LOCK_TIMEOUT_MS, main, migrate, migrationTarget } from "./migrate.mjs";

const LOCAL = "postgres://tablequeue:tablequeue@localhost:5433/tablequeue";
const PROD_DIRECT = "postgresql://owner:s3cret-pw@ep-prod-123.us-east-1.aws.neon.tech/neondb";
const PROD_POOLED =
  "postgresql://owner:s3cret-pw@ep-prod-123-pooler.us-east-1.aws.neon.tech/neondb";
const PREVIEW_DIRECT = "postgresql://owner:s3cret-pw@ep-prev-456.us-east-1.aws.neon.tech/neondb";
const PREVIEW_POOLED =
  "postgresql://owner:s3cret-pw@ep-prev-456-pooler.us-east-1.aws.neon.tech/neondb";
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

  it("asks pg for verify-full when Neon's URL says sslmode=require", () => {
    const target = migrationTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: `${PROD_DIRECT}?sslmode=require&channel_binding=require`,
    });
    expect(target.url).toBe(`${PROD_DIRECT}?sslmode=verify-full&channel_binding=require`);
  });

  it("labels a run outside Vercel as local", () => {
    expect(migrationTarget({ DATABASE_URL: LOCAL }).description).toBe(
      "migrating localhost (local)",
    );
  });
});

describe("migrationTarget: preview guard (a preview build never migrates production)", () => {
  // A complete preview: the runtime pool's DATABASE_URL points at the preview branch too.
  const preview = { VERCEL: "1", VERCEL_ENV: "preview", DATABASE_URL: PREVIEW_POOLED };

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

  it("treats a trailing dot (fully qualified host name) as the same host", () => {
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: `${PROD_HOST}.`,
      }),
    ).toThrow(/Preview build stopped/);
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PROD_DIRECT.replace(".neon.tech/", ".neon.tech./"),
        PRODUCTION_DATABASE_HOST: PROD_HOST,
      }),
    ).toThrow(/Preview build stopped/);
    expect(() =>
      migrationTarget({
        ...preview,
        DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
        PRODUCTION_DATABASE_HOST: "...",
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

describe("migrationTarget: the guard covers every non-production Vercel build", () => {
  it("refuses a Vercel build whose VERCEL_ENV is unset", () => {
    expect(() =>
      migrationTarget({
        VERCEL: "1",
        DATABASE_URL: PREVIEW_POOLED,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: PROD_HOST,
      }),
    ).toThrow(/build stopped/);
    expect(() =>
      migrationTarget({
        VERCEL: "1",
        DATABASE_URL: PREVIEW_POOLED,
        DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
      }),
    ).toThrow(/build stopped/);
  });

  it("refuses a development build against the production host or without the variable", () => {
    const development = { VERCEL: "1", VERCEL_ENV: "development", DATABASE_URL: PREVIEW_POOLED };
    expect(() =>
      migrationTarget({
        ...development,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
        PRODUCTION_DATABASE_HOST: PROD_HOST,
      }),
    ).toThrow(/build stopped/);
    expect(() =>
      migrationTarget({ ...development, DATABASE_URL_UNPOOLED: PREVIEW_DIRECT }),
    ).toThrow(/build stopped/);
  });

  it("treats VERCEL_ENV without VERCEL as a Vercel build", () => {
    expect(() => migrationTarget({ VERCEL_ENV: "preview", DATABASE_URL: PROD_POOLED })).toThrow(
      /DATABASE_URL_UNPOOLED/,
    );
    expect(() =>
      migrationTarget({ VERCEL_ENV: "preview", DATABASE_URL_UNPOOLED: PROD_DIRECT }),
    ).toThrow(/build stopped/);
  });

  it("refuses a PRODUCTION_DATABASE_HOST that is not a bare host name, without echoing it", () => {
    for (const value of [PROD_DIRECT, `${PROD_HOST}:5432`, `${PROD_HOST}/neondb`]) {
      let message = "";
      try {
        migrationTarget({
          VERCEL: "1",
          VERCEL_ENV: "preview",
          DATABASE_URL: PREVIEW_POOLED,
          DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
          PRODUCTION_DATABASE_HOST: value,
        });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/PRODUCTION_DATABASE_HOST must be a bare host name/);
      expect(message).not.toContain(value);
      expect(message).not.toContain("s3cret-pw");
    }
  });

  it("still lets a production build migrate without PRODUCTION_DATABASE_HOST", () => {
    const target = migrationTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: PROD_DIRECT,
      PRODUCTION_DATABASE_HOST: PROD_DIRECT,
    });
    expect(target.url).toBe(PROD_DIRECT);
  });
});

describe("migrationTarget: the guard also checks the runtime pool's DATABASE_URL", () => {
  const nonProduction = [
    { VERCEL: "1", VERCEL_ENV: "preview" },
    { VERCEL: "1", VERCEL_ENV: "development" },
    { VERCEL: "1" },
  ];

  it("refuses when DATABASE_URL points at production while DATABASE_URL_UNPOOLED does not", () => {
    for (const vercel of nonProduction) {
      for (const runtimeUrl of [
        PROD_POOLED,
        PROD_DIRECT,
        PROD_POOLED.replace("ep-prod-123", "EP-PROD-123"),
        PROD_POOLED.replace(".neon.tech/", ".neon.tech./"),
      ]) {
        let message = "";
        try {
          migrationTarget({
            ...vercel,
            DATABASE_URL: runtimeUrl,
            DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
            PRODUCTION_DATABASE_HOST: PROD_HOST,
          });
        } catch (error) {
          message = (error as Error).message;
        }
        expect(message).toMatch(/build stopped: the database is production or unverified/);
        expect(message).not.toContain("s3cret-pw");
        expect(message).not.toContain("ep-prod-123");
      }
    }
  });

  it("refuses a non-production Vercel build without DATABASE_URL (fails closed)", () => {
    for (const vercel of nonProduction) {
      for (const runtimeUrl of [undefined, ""]) {
        expect(() =>
          migrationTarget({
            ...vercel,
            DATABASE_URL: runtimeUrl,
            DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
            PRODUCTION_DATABASE_HOST: PROD_HOST,
          }),
        ).toThrow(/build stopped: DATABASE_URL is not set/);
      }
    }
  });

  it("still lets a production build migrate without DATABASE_URL", () => {
    const target = migrationTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: PROD_DIRECT,
    });
    expect(target.url).toBe(PROD_DIRECT);
  });
});

describe("migrationTarget: a URL that does not parse is refused without its value", () => {
  const BROKEN = "postgresql://owner:s3cret-pw@ep prev 456.neon.tech/neondb";

  function refusal(env: Record<string, string>): Error {
    try {
      migrationTarget(env);
    } catch (error) {
      return error as Error;
    }
    throw new Error("expected migrationTarget to throw");
  }

  it("names DATABASE_URL in a fresh error that carries no input or cause", () => {
    const error = refusal({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL: BROKEN,
      DATABASE_URL_UNPOOLED: PREVIEW_DIRECT,
      PRODUCTION_DATABASE_HOST: PROD_HOST,
    });
    expect(error.message).toBe("Preview build stopped: DATABASE_URL is not a valid URL");
    expect(error).not.toHaveProperty("input");
    expect(error.cause).toBeUndefined();
    expect(inspect(error)).not.toContain("s3cret-pw");
  });

  it("names the migrate target's variable the same way", () => {
    const preview = refusal({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL: PREVIEW_POOLED,
      DATABASE_URL_UNPOOLED: BROKEN,
      PRODUCTION_DATABASE_HOST: PROD_HOST,
    });
    expect(preview.message).toBe("Preview build stopped: DATABASE_URL_UNPOOLED is not a valid URL");
    const production = refusal({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL_UNPOOLED: BROKEN,
    });
    expect(production.message).toBe("DATABASE_URL_UNPOOLED is not a valid URL");
    const local = refusal({ DATABASE_URL: BROKEN });
    expect(local.message).toBe("DATABASE_URL is not a valid URL");
    for (const error of [preview, production, local]) {
      expect(error).not.toHaveProperty("input");
      expect(inspect(error)).not.toContain("s3cret-pw");
    }
  });
});

describe("Migration gives up with a clear error when another session holds the migration lock longer than the bound (default 60 s).", () => {
  // Nothing listens on port 1, so a run that tries to connect fails with ECONNREFUSED instead.
  const UNREACHABLE = "postgres://tablequeue:unused@127.0.0.1:1/none";

  it("waits at most 60 s for the migration lock by default", () => {
    expect(MIGRATION_LOCK_TIMEOUT_MS).toBe(60_000);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "200", 2147483648])(
    "refuses a lock bound of %o before connecting (0 would mean no bound)",
    async (lockTimeoutMs) => {
      await expect(
        migrate(UNREACHABLE, { log: () => {}, lockTimeoutMs: lockTimeoutMs as number }),
      ).rejects.toThrow(
        /lockTimeoutMs must be a whole number of milliseconds from 1 to 2147483647/,
      );
    },
  );
});

describe("main: errors the migrate CLI prints to the build log", () => {
  const EXAMPLE_HOST = "ep-example-123.us-east-1.aws.neon.tech";

  /** Runs the CLI with a migration that fails with `message`; returns what it printed. */
  async function printedFor(message: string): Promise<{ code: number; output: string }> {
    const lines: string[] = [];
    const code = await main(
      { DATABASE_URL: LOCAL },
      {
        run: async () => {
          throw new Error(message);
        },
        log: () => {},
        error: (line) => lines.push(line),
      },
    );
    return { code, output: lines.join("\n") };
  }

  it("returns 0 and logs the target when the run succeeds", async () => {
    const logged: string[] = [];
    const printed: string[] = [];
    const code = await main(
      { DATABASE_URL: LOCAL },
      {
        run: async () => {},
        log: (line) => logged.push(line),
        error: (line) => printed.push(line),
      },
    );
    expect(code).toBe(0);
    expect(logged).toEqual(["migrating localhost (local)"]);
    expect(printed).toEqual([]);
  });

  it("A failed run's error is printed without the user or password of any connection URL.", async () => {
    const messages = [
      `connect failed for postgresql://owner:s3cret-pw@${EXAMPLE_HOST}/neondb`,
      `two URLs: postgresql://owner:s3cret-pw@${EXAMPLE_HOST}/neondb postgres://owner:s3cret-pw@${EXAMPLE_HOST}:5432/other`,
      `no user: postgres://:s3cret-pw@${EXAMPLE_HOST}/neondb`,
      `unencoded: postgres://owner:s3cret-pw/with:colon@${EXAMPLE_HOST}/neondb`,
      `query string: postgresql://${EXAMPLE_HOST}/neondb?user=owner&password=s3cret-pw`,
      `no letter in the last 32 before ://: a${"1".repeat(32)}://owner:s3cret-pw@${EXAMPLE_HOST}/db`,
      `long scheme: postgresql+${"1".repeat(31)}://owner:s3cret-pw@${EXAMPLE_HOST}/neondb`,
    ];
    for (const message of messages) {
      const { code, output } = await printedFor(message);
      expect(code).toBe(1);
      expect(output).not.toMatch(/s3cret-pw|owner/);
      expect(output).toContain(EXAMPLE_HOST);
    }
  });
  it("A failed run's error is printed without the value of any password=… pair.", async () => {
    // [message, parts that must survive]
    const cases: [string, string[]][] = [
      [
        "connect failed: host=ep-example password=s3cret-pw dbname=neondb",
        ["host=ep-example", "dbname=neondb"],
      ],
      ["connect failed: password = 's3cret pw' user=example", ["user=example"]],
      ["the shell had PGPASSWORD=s3cret-pw set", ["PGPASSWORD=", " set"]],
      ["libpq form: password=s3cret&pw host=example", ["host=example"]],
      ['double quotes: password="s3cret-a s3cret-b" host=example', ["host=example"]],
      ["cut off mid-value: password='s3cret-a s3cret-b", []],
      ["libpq doubled quote: password='s3cret-a''s3cret-b' host=example", ["host=example"]],
      ["backslash, then doubled: password='s3cret-a\\\\''s3cret-b' host=example", ["host=example"]],
      ["cut off after a doubled quote: password='s3cret-a''s3cret-b", []],
      ["empty value: password='' host=example", ["host=example"]],
      [`long, cut off: password='${"''".repeat(50_000)}s3cret-b`, []],
      [
        `query string: postgresql://${EXAMPLE_HOST}/neondb?sslmode=require&password=s3cret-pw&x=1`,
        [EXAMPLE_HOST, "sslmode=require", "&x=1"],
      ],
    ];
    for (const [message, kept] of cases) {
      const { code, output } = await printedFor(message);
      expect(code).toBe(1);
      expect(output).not.toMatch(/s3cret/);
      expect(output).toContain("[redacted]");
      for (const part of kept) expect(output).toContain(part);
    }
  });
  it("An error without credentials is printed unchanged.", async () => {
    // Look-alikes of every redaction rule: an @ without ://, key=value pairs that are not a
    // password, and a word that starts with "password" but is not followed by =.
    const message =
      'migration 003_example.sql failed: column "password_hash" does not exist ' +
      "(owner@example.com, sslmode=require)";
    const { code, output } = await printedFor(message);
    expect(code).toBe(1);
    expect(output).toBe(message);
  });
  it("redacts a long message in linear time, with the same output as before", async () => {
    // A scheme longer than the 32 characters any real scheme needs still redacts the userinfo.
    const longScheme = `${"x".repeat(40)}postgresql://owner:s3cret-pw@${EXAMPLE_HOST}/neondb`;
    expect((await printedFor(longScheme)).output).toBe(
      `${"x".repeat(40)}postgresql://[redacted]@${EXAMPLE_HOST}/neondb`,
    );

    // ~200 KB without whitespace or "://": the userinfo rule must not rescan it from every start.
    const letters = "a".repeat(200_000);
    const message = `${letters} postgresql://owner:s3cret-pw@${EXAMPLE_HOST}/neondb`;
    const started = performance.now();
    const { output } = await printedFor(message);
    const elapsedMs = performance.now() - started;
    expect(output).toBe(`${letters} postgresql://[redacted]@${EXAMPLE_HOST}/neondb`);
    expect(elapsedMs).toBeLessThan(200);
  }, 120_000);
  it("keeps a role name in a server message, without the password", async () => {
    // A role name is not a secret and tells the reader which role failed (AD-9).
    const serverMessage = 'password authentication failed for user "neondb_owner"';
    expect((await printedFor(serverMessage)).output).toBe(serverMessage);

    const { code, output } = await printedFor(
      `connect to postgresql://neondb_owner:s3cret-pw@${EXAMPLE_HOST}/neondb failed: ${serverMessage}`,
    );
    expect(code).toBe(1);
    expect(output).toBe(
      `connect to postgresql://[redacted]@${EXAMPLE_HOST}/neondb failed: ${serverMessage}`,
    );
  });
});
