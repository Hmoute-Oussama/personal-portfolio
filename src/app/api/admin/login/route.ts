import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { ADMIN_SESSION_COOKIE, adminCookieOptions, createAdminSession, verifyPassword } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const body = await readJsonBody(request);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreJson({ error: "Enter your administrator password." }, { status: 400 });
  }

  try {
    const rateLimit = await consumeRateLimit(`admin-login:${getClientIp(request)}`, 5, 900);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many login attempts. Please try again later." }, { status: 429 });
    }

    if (!verifyPassword(parsed.data.password)) {
      return noStoreJson({ error: "Incorrect password." }, { status: 401 });
    }

    const response = noStoreJson({ ok: true });
    response.cookies.set(ADMIN_SESSION_COOKIE, createAdminSession(), adminCookieOptions);
    return response;
  } catch (error) {
    console.error("Administrator login failed.", error);
    return noStoreJson({ error: "Login is temporarily unavailable." }, { status: 503 });
  }
}
