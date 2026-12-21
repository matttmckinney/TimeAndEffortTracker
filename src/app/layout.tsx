import type { Metadata } from "next";
import localFont from "next/font/local";
import { Footer, Header } from "@/components/Chrome";
import { Motion } from "@/components/motion/Motion";
import "./globals.css";
import "./app.css";

// Self-hosted (OFL) variable fonts, so builds never depend on fetching Google Fonts.
const body = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", display: "swap" });
const head = localFont({ src: "./fonts/sora-latin-wght-normal.woff2", weight: "100 800", variable: "--font-head", display: "swap" });
const mono = localFont({ src: "./fonts/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Time and Effort Tracker | Head Start Solutions", template: "%s | Time and Effort Tracker" },
  description:
    "Staff log hours by grant, supervisors approve, and the tool produces the signed activity reports and effort certifications federal awards require.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${head.variable} ${mono.variable}`}>
      <body className={body.className}>
        <Header />
        <main>{children}</main>
        <Footer />
        <Motion />
      </body>
    </html>
  );
}
