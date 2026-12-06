import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./corporate.css";

// Self-hosted by next/font: no request to Google from the browser.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/* The business account manager portal, "Vellon Corporate". A working tool,
   not a marketing page: black on white (redesign approved 2026-12-01), light
   or dark with the browser, not the product site's look. */

export const metadata: Metadata = {
  metadataBase: new URL("https://corporate.vellon.ca"),
  title: "Vellon Corporate",
  robots: { index: false, follow: false },
};

export default function CorporateLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <div className={`cp ${inter.variable}`}>{children}</div>;
}
