import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Every expected string is a literal, never imported from the app, so a change to the app's text
// fails this test instead of changing what it expects.

/** The seeded staff account (`npm run db:seed-staff`); the error names the variable, not a value. */
function staffCredential(name: "STAFF_EMAIL" | "STAFF_PASSWORD"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: the E2E test signs in as the seeded staff`);
  return value;
}

// The guest page re-fetches every 5 s (STATUS_POLL_MS); 15 s is three polls.
const POLLED = { timeout: 15_000 };

test("A Playwright test signs up a guest who joins the queue, signs in as staff who calls next and seats the party, and checks that the guest page shows the seated outcome.", async ({
  browser,
}) => {
  const staffEmail = staffCredential("STAFF_EMAIL");
  const staffPassword = staffCredential("STAFF_PASSWORD");
  // Separate contexts, so the guest and staff sessions never share cookies.
  const guest = await (await browser.newContext()).newPage();
  const staff = await (await browser.newContext()).newPage();

  // Guest: register (a new account every run) and join with a party of 2.
  await guest.goto("/register");
  await guest.getByLabel("Email").fill(`guest-${randomUUID()}@example.com`);
  await guest.getByLabel("Password").fill("e2e-guest-password");
  await guest.getByRole("button", { name: "Create account" }).click();
  await expect(guest).toHaveURL(/\/queue$/);
  await guest.getByLabel("Party size").fill("2");
  await guest.getByRole("button", { name: "Join the waitlist" }).click();
  const waiting = guest.getByText(/^Waiting, number \d+, party of 2$/);
  await expect(waiting).toBeVisible();
  const number = Number((await waiting.textContent())?.match(/number (\d+)/)?.[1]);
  expect(number).toBeGreaterThan(0);

  // Staff: sign in; /start sends staff to the queue.
  await staff.goto("/sign-in");
  await staff.getByLabel("Email").fill(staffEmail);
  await staff.getByLabel("Password").fill(staffPassword);
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff).toHaveURL(/\/staff$/);

  // Staff calls next. The announced number proves it is this guest, not an older party.
  await staff.getByRole("button", { name: "Call next" }).click();
  await expect(staff.getByRole("status")).toHaveText(`Number ${number} called.`);
  await expect(guest.getByRole("heading", { name: "Your table is ready." })).toBeVisible(POLLED);

  // Staff seats the party.
  await staff.getByRole("button", { name: `Seat number ${number}`, exact: true }).click();
  await expect(staff.getByRole("status")).toHaveText(`Number ${number} seated.`);

  // Guest: the seated outcome. The sentence is in both the visible notice and the status region,
  // so the check names the region, then the join form that comes back.
  await expect(guest.getByRole("status")).toHaveText(
    "You've been seated. Enjoy your meal.",
    POLLED,
  );
  await expect(guest.getByRole("heading", { name: "How many people are with you?" })).toBeVisible();
});
