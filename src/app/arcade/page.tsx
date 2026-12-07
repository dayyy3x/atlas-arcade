import type { Metadata } from "next";
import Arcade from "@/components/arcade/Arcade";

export const metadata: Metadata = {
  title: "ATLAS ARCADE",
  // Installing Arcade from the browser uses its own name and logo.
  manifest: "/arcade/arcade.webmanifest",
  appleWebApp: { capable: true, title: "ATLAS Arcade" },
  icons: {
    icon: [32, 64, 192].map((n) => ({ url: `/arcade/brand/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })),
    apple: "/arcade/brand/icon-192.png",
  },
};

export default function ArcadePage() {
  return <Arcade />;
}
