// Serves the signed-in Steam account's own cached avatar PNG off disk.
// Path is derived entirely from Steam's own state — no user input reaches it.

import { readFileSync } from "node:fs";
import { steamRoot, currentUser } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

export async function GET() {
  const root = steamRoot();
  const u = root ? currentUser(root) : null;
  if (!u?.avatarPath) return new Response("no avatar", { status: 404 });
  try {
    const buf = readFileSync(u.avatarPath);
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" },
    });
  } catch {
    return new Response("avatar unreadable", { status: 404 });
  }
}
