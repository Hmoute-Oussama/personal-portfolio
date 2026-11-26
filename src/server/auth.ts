import "server-only";
import { cookies } from "next/headers";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { signValue, verifyValue } from "./signing";

export const ADMIN_SESSION_COOKIE = "portfolio_admin";
const SESSION_DURATION = 1000 * 60 * 60 * 8;

export const adminCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DURATION / 1000,
};

export function verifyPassword(password: string) {
  const stored = process.env.ADMIN_PASSWORD_HASH;
  if (!stored) throw new Error("ADMIN_PASSWORD_HASH is not configured.");

  const [algorithm, salt, hash] = stored.split(":");
  if (algorithm !== "scrypt" || !salt || !hash) return false;

  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return timingSafeEqual(actual, expected);
}

export function createAdminSession() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_DURATION })).toString("base64url");
  return signValue(payload);
}

function isValidSession(token: string | undefined) {
  const payload = verifyValue(token);
  if (!payload) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function isAdminRequest(request: Request) {
  const cookie = request.headers.get("cookie");
  const token = cookie?.split(";").find((part) => part.trim().startsWith(`${ADMIN_SESSION_COOKIE}=`))?.split("=")[1];
  return isValidSession(token);
}

export async function isAdmin() {
  const cookieStore = await cookies();
  return isValidSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}
