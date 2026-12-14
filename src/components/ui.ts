/**
 * Shared class names for the guest pages (#14 final design), so type and controls stay the same
 * everywhere. Phone sizes follow revision 4's scale; desktop (lg, 1024 px and up) follows the
 * final mock drawn at 1280 x 800. Colours come only from the surface tokens in globals.css.
 */
export const ui = {
  /** The main sentence: 34 / 700 on a phone, 52 / 700 on a desktop. */
  sentence: "text-[34px] font-bold leading-[1.1] tracking-[-0.02em] text-balance lg:text-[52px]",
  /** The facts line under the sentence. */
  facts: "text-[17px] font-medium lg:text-[21px]",
  /** Small, quiet text. */
  note: "text-[15px] text-ink-muted lg:text-base",
  /** A column of form controls; forms stay 420 px wide. */
  form: "flex w-full max-w-[420px] flex-col gap-4",
  label: "mb-1.5 block text-[15px] font-semibold lg:text-[17px]",
  field:
    "block min-h-[52px] w-full rounded-[10px] border-2 border-ink bg-field px-3 text-lg text-ink aria-invalid:border-error lg:min-h-14 lg:text-xl",
  hint: "mt-1.5 text-[15px] text-ink-muted",
  error: "mt-1.5 text-[15px] font-semibold text-error",
  /** A one-line message with a left bar: an outcome or a refused action. */
  notice: "border-l-4 border-current py-1 pl-3 text-[17px] font-medium lg:text-[19px]",
  buttonPrimary:
    "flex min-h-[52px] w-full items-center justify-center rounded-[10px] bg-accent px-4 text-base font-semibold text-on-accent disabled:opacity-60 lg:min-h-14 lg:text-lg",
  buttonQuiet:
    "flex min-h-[52px] w-full items-center justify-center rounded-[10px] border-2 border-current px-4 text-base font-semibold lg:min-h-14 lg:w-80 lg:text-lg",
  link: "font-semibold underline underline-offset-4",
} as const;
