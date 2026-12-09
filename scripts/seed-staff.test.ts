import { describe, it } from "vitest";

// Acceptance criteria from issue #15 (PRD §6.3).
describe("staff seed script", () => {
  it.todo(
    "**Staff seed:** The seed script reads the staff email and password from environment variables, refuses to run if either is missing or the password is shorter than 8 characters, hashes the password like a guest password, and re-running it updates the existing staff account instead of creating a duplicate; `.env.example` lists the variables with placeholders.",
  );
});
