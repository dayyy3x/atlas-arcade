import type { Metadata } from "next";
import Arcade from "@/components/arcade/Arcade";

export const metadata: Metadata = { title: "ATLAS ARCADE" };

export default function ArcadePage() {
  return <Arcade />;
}
