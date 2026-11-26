import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { signValue, verifyValue } from "./signing";

export const VISITOR_COOKIE = "portfolio_visitor";

export const visitorCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

export function getVisitor(request: Request) {
  const existing = verifyValue(request.headers.get("cookie")?.split(";").find((part) => part.trim().startsWith(`${VISITOR_COOKIE}=`))?.split("=")[1]);
  const id = existing || randomUUID();
  return {
    id,
    key: createHash("sha256").update(id).digest("hex"),
    token: existing ? undefined : signValue(id),
  };
}
