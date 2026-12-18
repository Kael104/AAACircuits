import type { Metadata } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import "./globals.css";

export const metadata: Metadata = {
  title: "AAACircuits: circuit analysis worksheets",
  description: "Free circuit analysis worksheets with answer keys, ready to print as PDF.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  preload("/fonts/NotoSans-Regular.ttf", { as: "font", type: "font/ttf", crossOrigin: "anonymous" });
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
