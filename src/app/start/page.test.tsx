import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const connection = vi.fn();
// Like Next's redirect(), it never returns: it throws the redirect signal.
const redirect = vi.fn<(url: string) => never>();
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/server", () => ({ connection }));
vi.mock("@/auth", () => ({ auth }));

const { default: StartPage } = await import("./page");

const USER_ID = "44444444-4444-4444-8444-444444444444";

/** The request-time part behind the page's Suspense boundary, called the way a request runs it. */
async function runStart(): Promise<unknown> {
  const shell = StartPage() as ReactElement<{ children: ReactElement<object> }>;
  const inner = shell.props.children;
  const Start = inner.type as (props: object) => Promise<unknown>;
  return Start(inner.props);
}

beforeEach(() => {
  vi.resetAllMocks();
  redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  });
});

// Acceptance criteria from issue #15 (PRD §6.2). Sign-in lands here (plan, "Staff landing after
// sign-in"): only this page knows the role after sign-in, so it sends each account to its own page.
describe("sign-in landing (/start)", () => {
  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.", () => {
    it.each([
      ["staff", { user: { id: USER_ID, role: "staff" } }, "/staff"],
      // /account until #23 merges, which moves the guest page to /queue (plan, "Merging with #23").
      ["a guest", { user: { id: USER_ID, role: "guest" } }, "/account"],
      ["a visitor who is not signed in", null, "/sign-in"],
    ])("sends %s to %s", async (_who, session, url) => {
      auth.mockResolvedValue(session);

      await expect(runStart()).rejects.toThrow(`NEXT_REDIRECT ${url}`);

      expect(redirect).toHaveBeenCalledWith(url);
    });

    it("reads the session only at request time: connection() before auth()", async () => {
      auth.mockResolvedValue({ user: { id: USER_ID, role: "staff" } });

      await expect(runStart()).rejects.toThrow("NEXT_REDIRECT");

      expect(connection).toHaveBeenCalledOnce();
      expect(connection.mock.invocationCallOrder[0]).toBeLessThan(auth.mock.invocationCallOrder[0]);
    });
  });
});
