import { describe, expect, it } from "vitest";
import { withExplicitSslMode } from "./ssl-mode.mjs";

const NEON = "postgresql://owner:s3cret-pw@ep-prod-123.us-east-1.aws.neon.tech/neondb";

describe("withExplicitSslMode: ask pg for the TLS checks it already applies", () => {
  it("turns Neon's sslmode=require into verify-full and keeps every other part", () => {
    expect(withExplicitSslMode(`${NEON}?sslmode=require&channel_binding=require`)).toBe(
      `${NEON}?sslmode=verify-full&channel_binding=require`,
    );
    expect(withExplicitSslMode(`${NEON}?channel_binding=require&sslmode=require`)).toBe(
      `${NEON}?channel_binding=require&sslmode=verify-full`,
    );
  });

  it("treats prefer and verify-ca, which pg also aliases to verify-full, the same way", () => {
    expect(withExplicitSslMode(`${NEON}?sslmode=prefer`)).toBe(`${NEON}?sslmode=verify-full`);
    expect(withExplicitSslMode(`${NEON}?sslmode=verify-ca`)).toBe(`${NEON}?sslmode=verify-full`);
  });

  it("leaves URLs without an aliased mode unchanged", () => {
    for (const url of [
      "postgres://tablequeue:tablequeue@localhost:5433/tablequeue",
      `${NEON}?sslmode=verify-full`,
      `${NEON}?sslmode=disable`,
      `${NEON}?application_name=sslmode=require`,
    ]) {
      expect(withExplicitSslMode(url)).toBe(url);
    }
  });

  it("rewrites only the query string, never a password that looks like a parameter", () => {
    const tricky = "postgresql://owner:pw&sslmode=require&x@ep-prod-123.neon.tech/neondb";
    expect(withExplicitSslMode(tricky)).toBe(tricky);
    expect(withExplicitSslMode(`${tricky}?sslmode=require`)).toBe(`${tricky}?sslmode=verify-full`);
  });

  it("matches the key exactly as pg does, so an upper-case SSLMODE pg ignores stays ignored", () => {
    const url = `${NEON}?SSLMODE=require`;
    expect(withExplicitSslMode(url)).toBe(url);
  });

  it("leaves a URL that opts into libpq semantics unchanged", () => {
    const url = `${NEON}?uselibpqcompat=true&sslmode=require`;
    expect(withExplicitSslMode(url)).toBe(url);
  });
});
