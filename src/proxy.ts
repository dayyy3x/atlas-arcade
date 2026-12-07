// Arcade starts programs and can sleep the PC, so it only answers this machine, and
// only its own page may change anything.
import { NextResponse, type NextRequest } from "next/server";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function fromAnotherSite(req: NextRequest): boolean {
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;   // not a browser page (local scripts)
  try { return new URL(origin).host !== req.headers.get("host"); } catch { return true; }   // "null" origin
}

export function proxy(req: NextRequest) {
  if (!LOCAL.test(req.headers.get("host") ?? "")) return new NextResponse("Not found", { status: 404 });
  // Without this, any website open in the browser could POST to localhost.
  if (req.method !== "GET" && req.method !== "HEAD" && fromAnotherSite(req)) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  return NextResponse.next();
}
