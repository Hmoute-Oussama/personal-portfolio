import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

function getSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET must contain at least 32 characters.");
  }
  return secret;
}

export function signValue(value: string) {
  const signature = createHmac("sha256", getSecret()).update(value).digest("base64url");
  return `${value}.${signature}`;
}

export function verifyValue(token: string | undefined) {
  if (!token) return null;

  const separator = token.lastIndexOf(".");
  if (separator < 1) return null;

  const value = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = createHmac("sha256", getSecret()).update(value).digest("base64url");

  try {
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  } catch {
    return null;
  }

  return value;
}
