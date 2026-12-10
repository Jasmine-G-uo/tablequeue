// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "./page";

afterEach(cleanup);

// The home page (restyled in #14). TableQueue is used on any device, so its copy names none.
describe("home page", () => {
  it("invites the visitor to join the waitlist without assuming a device", () => {
    const { container } = render(<Home />);

    expect(screen.getByRole("heading", { level: 1, name: "Join the waitlist" })).toBeVisible();
    expect(screen.getByText("Hold your place in line and follow it live.")).toBeVisible();
    expect(container.textContent).not.toMatch(/phone|mobile|device/i);
  });

  it("links to creating an account and to signing in", () => {
    render(<Home />);

    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  });
});
