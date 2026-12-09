import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const req = (method: string, headers: Record<string, string>) =>
  new NextRequest("http://localhost:3010/api/arcade/shelf", { method, headers: { host: "localhost:3010", ...headers } });

describe("proxy", () => {
  it("only answers this machine", () => {
    expect(proxy(req("GET", { host: "example.com" })).status).toBe(404);
    expect(proxy(req("GET", { host: "192.168.1.20:3010" })).status).toBe(404);
  });

  it("lets Arcade's own page read and change things", () => {
    expect(proxy(req("GET", {})).status).toBe(200);
    expect(proxy(req("POST", { origin: "http://localhost:3010", "sec-fetch-site": "same-origin" })).status).toBe(200);
  });

  it("refuses changes from another website", () => {
    expect(proxy(req("POST", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(proxy(req("POST", { origin: "https://evil.example" })).status).toBe(403);
    expect(proxy(req("POST", { origin: "null" })).status).toBe(403);
  });
});
