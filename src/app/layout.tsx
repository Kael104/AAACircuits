import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import "./globals.css";

const TITLE = "AAACircuits: circuit analysis worksheets";
const DESCRIPTION =
  "Free circuit analysis worksheets on DC circuits, nodal and mesh analysis, Thévenin and Norton equivalents, and dependent sources, with an answer key in every PDF.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "AAACircuits",
  openGraph: { type: "website", siteName: "AAACircuits", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#f3f5f7" };

export default function RootLayout({ children }: { children: ReactNode }) {
  preload("/fonts/NotoSans-Regular.ttf", { as: "font", type: "font/ttf", crossOrigin: "anonymous" });
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
