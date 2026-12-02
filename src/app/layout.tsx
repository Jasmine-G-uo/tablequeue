import type { Metadata } from "next";
import { schibsted } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "TableQueue",
  description: "Join the restaurant's waitlist from your phone and see how many parties are ahead.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${schibsted.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
