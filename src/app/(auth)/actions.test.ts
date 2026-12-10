import { AuthError } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const registerGuest = vi.fn();
// next-auth itself does not load under Vitest (it imports "next/server" without an extension), so
// the test and actions.ts share this stand-in AuthError class.
vi.mock("next-auth", () => ({ AuthError: class AuthError extends Error {} }));
vi.mock("@/auth", () => ({ signIn, signOut: vi.fn() }));
vi.mock("@/lib/auth/users", () => ({ registerGuest }));
vi.mock("@/lib/db/pool", () => ({ getPool: vi.fn() }));

const { registerAction, signInAction } = await import("./actions");

function form(email: string, password: string): FormData {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}

beforeEach(() => {
  signIn.mockReset();
  registerGuest.mockReset();
});

// Acceptance criteria from issue #2 (US-01).
describe("A visitor can register with an email and a password; the new account has the guest role.", () => {
  it("asks the new guest to sign in when the automatic sign-in fails, instead of crashing", async () => {
    // e.g. someone already locked this email with 5 wrong passwords before it was registered
    registerGuest.mockResolvedValue({ ok: true, value: { id: "u1", role: "guest" } });
    signIn.mockRejectedValue(new AuthError("CredentialsSignin"));
    expect(await registerAction(undefined, form("ann@example.com", "correct-horse"))).toEqual({
      error: "Your account was created. Please sign in.",
      values: { email: "ann@example.com" },
    });
  });

  it("does not swallow other errors, such as Next's redirect signal", async () => {
    registerGuest.mockResolvedValue({ ok: true, value: { id: "u1", role: "guest" } });
    const redirect = new Error("NEXT_REDIRECT");
    signIn.mockRejectedValue(redirect);
    await expect(registerAction(undefined, form("ann@example.com", "correct-horse"))).rejects.toBe(
      redirect,
    );
  });
});

// Issue #14 moves the signed-in guest's landing from the /account placeholder to /queue. Since #15,
// sign-in lands on /start, which sends a guest on to /queue (src/app/start/page.test.tsx).
describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.", () => {
  it("sends a guest who signs in to the queue page, by way of /start", async () => {
    await signInAction(undefined, form("ann@example.com", "correct-horse"));

    expect(signIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ redirectTo: "/start" }),
    );
  });

  it("sends a newly registered guest to the queue page", async () => {
    registerGuest.mockResolvedValue({ ok: true, value: { id: "u1", role: "guest" } });

    await registerAction(undefined, form("ann@example.com", "correct-horse"));

    expect(signIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ redirectTo: "/queue" }),
    );
  });
});

describe("Sign-in succeeds with correct credentials and fails with the single code `invalid_credentials` for both a wrong password and an unknown email.", () => {
  it("shows the one generic message when Auth.js rejects the credentials", async () => {
    signIn.mockRejectedValue(new AuthError("CredentialsSignin"));
    expect(await signInAction(undefined, form("ann@example.com", "wrong-horse"))).toEqual({
      error: "Email or password is incorrect.",
      values: { email: "ann@example.com" },
    });
  });

  it("does not swallow other errors, such as Next's redirect signal after a successful sign-in", async () => {
    const redirect = new Error("NEXT_REDIRECT");
    signIn.mockRejectedValue(redirect);
    await expect(signInAction(undefined, form("ann@example.com", "correct-horse"))).rejects.toBe(
      redirect,
    );
  });
});

// Issue #14 restyled sign-in and register; the owner found that a failed submit cleared the email.
// React 19 resets a form after its action, so the action gives back what the visitor typed.
describe("keeping the typed email after a failed submit", () => {
  it("returns the typed email, and never the password, when registration is refused", async () => {
    registerGuest.mockResolvedValue({ ok: false, error: { code: "invalid_password" } });

    const state = await registerAction(undefined, form("sam.lee2@example.com", "short"));

    expect(state).toEqual({
      error: "Use a password of at least 8 characters (at most 72 bytes).",
      values: { email: "sam.lee2@example.com" },
    });
    expect(JSON.stringify(state)).not.toContain("short");
  });

  it("returns the typed email, and never the password, when sign-in fails", async () => {
    signIn.mockRejectedValue(new AuthError("CredentialsSignin"));

    const state = await signInAction(undefined, form("sam.lee2@example.com", "wrong-horse"));

    expect(state).toEqual({
      error: "Email or password is incorrect.",
      values: { email: "sam.lee2@example.com" },
    });
    expect(JSON.stringify(state)).not.toContain("wrong-horse");
  });
});

// Acceptance criteria from issue #15 (PRD §6.2): staff landed on /forbidden after sign-in, because
// sign-in went straight to the guest page. /start sends each account to its own page.
describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.", () => {
  it("signs in with /start as the landing page, which routes by role", async () => {
    const redirect = new Error("NEXT_REDIRECT");
    signIn.mockRejectedValue(redirect);

    await expect(signInAction(undefined, form("host@example.com", "correct-horse"))).rejects.toBe(
      redirect,
    );

    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "host@example.com",
      password: "correct-horse",
      redirectTo: "/start",
    });
  });
});
