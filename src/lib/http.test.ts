import { afterEach, describe, expect, it, vi } from "vitest";
import { getClientIp, isSameOrigin, readJsonBody } from "./http";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isSameOrigin", () => {
  it("accepts the configured production origin and rejects other origins", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://portfolio.example");
    expect(isSameOrigin(new Request("http://127.0.0.1:3000/api/star", {
      method: "POST",
      headers: { Origin: "https://portfolio.example" },
    }))).toBe(true);
    expect(isSameOrigin(new Request("http://127.0.0.1:3000/api/star", {
      method: "POST",
      headers: { Origin: "https://attacker.example" },
    }))).toBe(false);
  });

  it("accepts the request origin across local hostnames in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(isSameOrigin(new Request("http://localhost:3000/api/star", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000", "X-Forwarded-Proto": "http", Origin: "http://127.0.0.1:3000" },
    }))).toBe(true);
    expect(isSameOrigin(new Request("http://localhost:3000/api/star", {
      method: "POST",
      headers: { Host: "localhost:3000", Origin: "http://localhost:3000" },
    }))).toBe(true);
    expect(isSameOrigin(new Request("http://localhost:3000/api/star", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000", Origin: "http://localhost:3000" },
    }))).toBe(true);
    expect(isSameOrigin(new Request("http://localhost:3000/api/star", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000", Origin: "http://localhost:3001" },
    }))).toBe(false);
    expect(isSameOrigin(new Request("http://localhost:3000/api/star", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000", Origin: "http://attacker.localhost:3000" },
    }))).toBe(false);
  });

  it("rejects missing origins", () => {
    expect(isSameOrigin(new Request("https://portfolio.example/api/star", { method: "POST" }))).toBe(false);
  });
});

describe("readJsonBody", () => {
  it("parses JSON and rejects malformed or oversized bodies", async () => {
    expect(await readJsonBody(new Request("https://portfolio.example", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    }))).toEqual({ ok: true });
    expect(await readJsonBody(new Request("https://portfolio.example", {
      method: "POST",
      body: "not-json",
    }))).toBeNull();
    expect(await readJsonBody(new Request("https://portfolio.example", {
      method: "POST",
      headers: { "Content-Length": "20000" },
      body: "{}",
    }))).toBeNull();
  });
});

describe("getClientIp", () => {
  it("uses the first forwarded address", () => {
    expect(getClientIp(new Request("https://portfolio.example", {
      headers: { "X-Forwarded-For": "203.0.113.1, 10.0.0.1" },
    }))).toBe("203.0.113.1");
  });
});
