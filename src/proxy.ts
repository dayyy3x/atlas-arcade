// Arcade starts programs and can sleep the PC, so it only answers this machine.
import { NextResponse, type NextRequest } from "next/server";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export function proxy(req: NextRequest) {
  return LOCAL.test(req.headers.get("host") ?? "") ? NextResponse.next() : new NextResponse("Not found", { status: 404 });
}
