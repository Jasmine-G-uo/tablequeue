import { Schibsted_Grotesk } from "next/font/google";

/** The guest pages' one typeface (#14 final design). Variable, so weights 400–700 need no list. */
export const schibsted = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
});
