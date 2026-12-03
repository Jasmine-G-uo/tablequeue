/**
 * A form field is always text, so the join form's party size is converted once, here at the
 * boundary: 1-2 plain ASCII digits become a number; anything else is passed on unchanged for the
 * domain's `validatePartySize` to reject. A plain module, not the `"use server"` actions file,
 * which may only export async functions.
 */
export function partySizeFromForm(value: FormDataEntryValue | null): unknown {
  if (typeof value === "string" && /^[0-9]{1,2}$/.test(value)) return Number(value);
  return value;
}
