// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CredentialsForm } from "./credentials-form";

afterEach(cleanup);

// Issue #14 restyled sign-in and register. React 19 resets a form after its action, so the email
// must come back from the action's state; the password must not.
describe("CredentialsForm", () => {
  it("keeps the typed email and clears the password after a refused submit", async () => {
    const user = userEvent.setup();
    const action = vi.fn().mockResolvedValue({
      error: "Use a password of at least 8 characters (at most 72 bytes).",
      values: { email: "sam.lee2@example.com" },
    });
    render(
      <CredentialsForm
        action={action}
        submitLabel="Create account"
        passwordAutoComplete="new-password"
      />,
    );

    await user.type(screen.getByLabelText("Email"), "sam.lee2@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await screen.findByText("Use a password of at least 8 characters (at most 72 bytes).");
    expect(screen.getByLabelText("Email")).toHaveValue("sam.lee2@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });
});
