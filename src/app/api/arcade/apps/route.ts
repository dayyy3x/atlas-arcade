// ATLAS ARCADE — external app handoff (PS Remote Play today).
//
// GET  → which known external apps are actually installed on this box.
// POST → launch one BY ID. The client never supplies a path; the id is looked
//        up in the server-side registry and the resolved exe must exist on disk.

import { existsSync } from "node:fs";
import { closeApp, openApp } from "@/lib/arcadeEmulators";
import { listApps, resolveApp } from "@/lib/externalApps";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

export async function GET() {
  const apps = listApps();
  return Response.json({
    ok: true,
    apps: apps.map((a) => ({ id: a.id, name: a.name, blurb: a.blurb, installed: !!a.exe })),
    ...freshness("disk"),
  });
}

export async function POST(req: Request) {
  let id = "";
  let action = "launch";
  try {
    const body = await req.json();
    id = String(body?.app ?? "").trim();
    action = String(body?.action ?? "launch").trim();
  } catch {
    return Response.json({ ok: false, error: "bad json body" }, { status: 400 });
  }

  const app = resolveApp(id);
  if (!app) return Response.json({ ok: false, error: `unknown app: ${id.slice(0, 32)}` }, { status: 400 });
  if (!app.exe || !existsSync(app.exe)) {
    return Response.json({ ok: false, error: `${app.name} is not installed on this PC` }, { status: 404 });
  }

  try {
    if (action === "quit") {
      const r = await closeApp(app.exe);
      return Response.json(r.ok ? { ok: true, id: app.id, quit: true, wasRunning: r.wasRunning } : { ok: false, error: `${app.name} wouldn't close` }, { status: r.ok ? 200 : 500 });
    }
    // Only a success once the app's window is really there.
    const state = await openApp(app.exe);
    if (state === "failed") return Response.json({ ok: false, error: `${app.name} didn't open` }, { status: 502 });
    return Response.json({ ok: true, state, id: app.id, name: app.name });
  } catch (e) {
    console.error(`[arcade/apps] ${action} ${app.id} failed:`, (e as Error)?.message?.slice(0, 200));
    return Response.json({ ok: false, error: `Couldn't reach ${app.name}` }, { status: 500 });
  }
}
