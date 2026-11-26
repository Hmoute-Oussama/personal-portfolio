import { randomBytes, scryptSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ADMIN_SESSION_COOKIE, createAdminSession, isAdminRequest, verifyPassword } from "./auth";

const originalHash = process.env.ADMIN_PASSWORD_HASH;
const originalSecret = process.env.ADMIN_SESSION_SECRET;

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = "test-secret-with-at-least-32-characters";
});

afterEach(() => {
  if (originalHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
  else process.env.ADMIN_PASSWORD_HASH = originalHash;
  if (originalSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
  else process.env.ADMIN_SESSION_SECRET = originalSecret;
});

describe("verifyPassword", () => {
  it("accepts the correct password and rejects incorrect or malformed hashes", () => {
    const password = "correct-test-password";
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(password, salt, 64).toString("hex");
    process.env.ADMIN_PASSWORD_HASH = `scrypt:${salt}:${hash}`;

    expect(verifyPassword(password)).toBe(true);
    expect(verifyPassword("wrong-test-password")).toBe(false);
    process.env.ADMIN_PASSWORD_HASH = "malformed";
    expect(verifyPassword(password)).toBe(false);
  });
});

describe("admin sessions", () => {
  it("accepts a valid signed session and rejects tampering", () => {
    const token = createAdminSession();
    const request = new Request("https://portfolio.example/admin", {
      headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${token}` },
    });
    expect(isAdminRequest(request)).toBe(true);
    expect(isAdminRequest(new Request("https://portfolio.example/admin", {
      headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${token.slice(0, -1)}x` },
    }))).toBe(false);
  });
});
