// The routes that can start programs or change saved data must turn away bad input
// before doing anything. Every request here is one they should refuse, so running the
// tests never starts a game, sleeps the PC or edits your library.
import { describe, expect, it } from "vitest";
import * as launch from "@/app/api/arcade/launch/route";
import * as power from "@/app/api/arcade/power/route";
import * as shelf from "@/app/api/arcade/shelf/route";
import * as steamart from "@/app/api/arcade/steamart/route";
import * as ps1 from "@/app/api/arcade/ps1/route";
import * as ps2 from "@/app/api/arcade/ps2/route";
import * as ps3 from "@/app/api/arcade/ps3/route";
import * as nswitch from "@/app/api/arcade/switch/route";

const post = (body: unknown) =>
  new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("launching a Steam game", () => {
  it("refuses a body that isn't JSON", async () => {
    expect((await launch.POST(post("{not json"))).status).toBe(400);
  });
  it.each(["", "abc", "../730", "730; calc", "12345678901", "-1"])("refuses the app id %j", async (appid) => {
    const r = await launch.POST(post({ appid }));
    expect(r.status).toBe(400);
    expect((await r.json()).ok).toBe(false);
  });
});

describe("power", () => {
  it("refuses a body that isn't JSON", async () => {
    expect((await power.POST(post("nope"))).status).toBe(400);
  });
  it.each(["", "shutdown", "restart", "SLEEP ", "rm -rf"])("only knows its own actions, not %j", async (action) => {
    expect((await power.POST(post({ action: action === "SLEEP " ? "Sleep!" : action }))).status).toBe(400);
  });
});

describe("saved library changes", () => {
  it("refuses a body that isn't JSON", async () => {
    expect((await shelf.POST(post("{"))).status).toBe(400);
  });
  it("refuses an unknown change", async () => {
    expect((await shelf.POST(post({ op: "delete-everything", key: "steam:730" }))).status).toBe(400);
    expect((await shelf.POST(post({ op: "__proto__", key: "steam:730" }))).status).toBe(400);
  });
  it.each(["", "730", "../../etc", "steam:", "steam:730/../x"])("refuses the game key %j", async (key) => {
    expect((await shelf.POST(post({ op: "favorite", key, on: true }))).status).toBe(400);
  });
  it("refuses a wishlist item without the details it needs", async () => {
    expect((await shelf.POST(post({ op: "wish", on: true, item: { name: "No id" } }))).status).toBe(400);
  });
});

describe("Steam art", () => {
  const get = (q: string) => steamart.GET(new Request(`http://localhost/api/arcade/steamart?${q}`));
  it.each(["app=abc&kind=header", "app=../1&kind=header", "app=730&kind=secrets", "app=730&kind=__proto__", "kind=header", "app=730"])("refuses %s", (q) => {
    expect(get(q).status).toBe(404);
  });
  it("answers a real request with the picture or the address of Steam's copy", () => {
    const r = get("app=730&kind=header");
    expect([200, 302]).toContain(r.status);
    if (r.status === 302) expect(r.headers.get("location")).toMatch(/^https:\/\/cdn\.cloudflare\.steamstatic\.com\/steam\/apps\/730\//);
  });
});

describe.each([["PS1", ps1], ["PS2", ps2], ["PS3", ps3], ["Switch", nswitch]] as const)("starting a %s game", (_name, route) => {
  it("refuses a body that isn't JSON", async () => {
    expect((await route.POST(post("{"))).status).toBe(400);
  });
  it("refuses a request without a game", async () => {
    expect((await route.POST(post({}))).status).toBe(400);
  });
  it("never starts a game it doesn't know", async () => {
    const r = await route.POST(post({ id: "no-such-game-for-tests" }));
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await r.json()).ok).toBe(false);
  });
  it("lists games without saying where they are on disk", async () => {
    const body = await (await route.GET()).json();
    expect(body.ok).toBe(true);
    for (const g of body.games) expect(g).not.toHaveProperty("file");
  });
});
