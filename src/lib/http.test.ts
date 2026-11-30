import { afterEach, describe, expect, it, vi } from "vitest";
import { getClientIp, readJsonBody } from "./http";

function requestFromChunks(chunks: Uint8Array[], headers?: HeadersInit) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Request("http://localhost/api/test", { method: "POST", body, headers, duplex: "half" } as RequestInit);
}

afterEach(() => vi.unstubAllEnvs());

describe("readJsonBody", () => {
  it("parses JSON split across chunks and UTF-8 boundaries", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ name: "Oussama", role: "engineer" }));
    const request = requestFromChunks([bytes.slice(0, 18), bytes.slice(18, 19), bytes.slice(19)]);
    await expect(readJsonBody(request)).resolves.toEqual({ name: "Oussama", role: "engineer" });
  });

  it("rejects oversized chunked bodies even when Content-Length is false", async () => {
    const request = requestFromChunks([new TextEncoder().encode(`{"value":"${"x".repeat(17_000)}"}`)], {
      "content-length": "1",
    });
    await expect(readJsonBody(request)).resolves.toBeNull();
  });

  it("rejects invalid JSON and invalid UTF-8", async () => {
    await expect(readJsonBody(requestFromChunks([new TextEncoder().encode("{broken}")]))).resolves.toBeNull();
    await expect(readJsonBody(requestFromChunks([new Uint8Array([0xc3, 0x28])]))).resolves.toBeNull();
  });
});

describe("getClientIp", () => {
  it("does not trust arbitrary forwarded headers outside Vercel", () => {
    vi.stubEnv("VERCEL", "");
    const request = new Request("http://localhost", { headers: { "x-forwarded-for": "203.0.113.10" } });
    expect(getClientIp(request)).toBe("local");
  });

  it("uses the Vercel platform header on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    const request = new Request("http://localhost", {
      headers: { "x-vercel-forwarded-for": "203.0.113.10", "x-forwarded-for": "198.51.100.2" },
    });
    expect(getClientIp(request)).toBe("203.0.113.10");
  });
});
