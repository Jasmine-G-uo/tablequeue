/**
 * The name in the guest greeting ("Hi, <name>"), the owner's rule (plan, "Guest greeting"): the
 * email's local part, cut at the first ".", "_", or digit, with the first letter capitalised and
 * the rest lower-case. `null` when nothing is left, and then no greeting is shown. The one place
 * the rule lives, so a later change (for example a display-name field) touches only this.
 */
export function greetingName(email: string | null | undefined): string | null {
  if (!email) return null;
  // Everything from the first "@", ".", "_", or digit onwards is dropped.
  const name = email.replace(/[@._0-9][\s\S]*$/, "");
  if (name === "") return null;
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}
