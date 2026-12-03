import type { Metadata } from "next";
import { schibsted } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "TableQueue",
  description: "Join the restaurant's waitlist, hold your place in line, and follow it live.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${schibsted.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
