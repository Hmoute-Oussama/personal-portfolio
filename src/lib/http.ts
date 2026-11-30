import { NextResponse } from "next/server";

export function getClientIp(request: Request) {
  if (process.env.VERCEL) {
    return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() || "unknown";
  }
  return "local";
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const actualUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    const host = request.headers.get("host");
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProtocol ? `${forwardedProtocol}:` : requestUrl.protocol;
    const requestOrigin = host ? new URL(`${protocol}//${host}`) : requestUrl;
    if (actualUrl.origin === requestOrigin.origin) return true;
    if (process.env.NODE_ENV !== "production") {
      const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
      return loopbackHosts.has(actualUrl.hostname) &&
        loopbackHosts.has(requestOrigin.hostname) &&
        actualUrl.protocol === requestOrigin.protocol &&
        actualUrl.port === requestOrigin.port;
    }
    if (!process.env.APP_URL) return false;
    return actualUrl.origin === new URL(process.env.APP_URL).origin;
  } catch {
    return false;
  }
}

export async function readJsonBody(request: Request) {
  const limit = 16_384;
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > limit || !request.body) return null;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) return null;
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream may already be closed or cancelled by the client.
    }
    reader.releaseLock();
  }
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function noStoreJson(data: unknown, init?: ResponseInit) {
  const response = NextResponse.json(data, init);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
