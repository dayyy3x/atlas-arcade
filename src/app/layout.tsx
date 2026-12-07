import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "ATLAS ARCADE", description: "One couch-friendly launcher for the games on your PC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
