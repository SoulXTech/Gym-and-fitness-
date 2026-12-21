import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const manrope = localFont({
  src: [
    { path: "./fonts/manrope-latin.woff2", weight: "400 800", style: "normal" },
    { path: "./fonts/manrope-latin-ext.woff2", weight: "400 800", style: "normal" },
  ],
  variable: "--font-manrope",
  display: "swap",
});

const lilitaOne = localFont({
  src: [{ path: "./fonts/lilita-one-latin.woff2", weight: "400", style: "normal" }],
  variable: "--font-lilita",
  display: "swap",
});

export const metadata: Metadata = {
  title: "IronDesk Gym — Coached Strength & Gym Management",
  description:
    "Coached strength training, friendly people and a front door that opens with a tap.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${manrope.variable} ${lilitaOne.variable}`}>
      <body className="antialiased bg-[#FAF8FF] text-[#24103F]">{children}</body>
    </html>
  );
}
