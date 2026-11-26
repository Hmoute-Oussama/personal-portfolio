import { isSameOrigin, noStoreJson } from "@/lib/http";
import { ADMIN_SESSION_COOKIE, adminCookieOptions } from "@/server/auth";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const response = noStoreJson({ ok: true });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", { ...adminCookieOptions, maxAge: 0 });
  return response;
}
