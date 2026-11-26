import { NextResponse } from "next/server";

export function getClientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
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
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16_384) return null;

  const body = await request.text();
  if (body.length > 16_384) return null;

  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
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
