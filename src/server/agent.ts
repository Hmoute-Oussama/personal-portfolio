import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { signValue, verifyValue } from "./signing";

// ---------------------------------------------------------------------------
// Visitor cookie helpers
// ---------------------------------------------------------------------------

const AGENT_VISITOR_COOKIE = "agent_visitor";
const AGENT_VISITOR_SECRET = "AGENT_VISITOR_SECRET";
const AGENT_VISITOR_MAX_AGE = 60 * 60 * 24 * 365;

export class AgentProxyError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getAgentVisitor(request: Request): {
  key: string;
  token: string | undefined;
} {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${AGENT_VISITOR_COOKIE}=`));
  const existing = verifyValue(
    cookie?.slice(AGENT_VISITOR_COOKIE.length + 1),
    AGENT_VISITOR_SECRET,
  );
  const id = existing || randomUUID();
  return {
    key: createHash("sha256").update(id).digest("hex"),
    token: existing ? undefined : signValue(id, AGENT_VISITOR_SECRET),
  };
}

// ---------------------------------------------------------------------------
// Proxy helper — forwards requests to the Python FastAPI backend
// ---------------------------------------------------------------------------

export async function callAgent(
  request: Request,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const apiUrl = process.env.AGENT_API_URL;
  const internalToken = process.env.AGENT_INTERNAL_TOKEN;
  if (!apiUrl || !internalToken) {
    throw new AgentProxyError(503, "The assistant is not configured yet.");
  }

  let visitor: ReturnType<typeof getAgentVisitor>;
  try {
    visitor = getAgentVisitor(request);
  } catch {
    throw new AgentProxyError(503, "The assistant is not configured yet.");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${internalToken}`);
  headers.set("X-Visitor-Hash", visitor.key);

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new AgentProxyError(502, "The assistant is temporarily unavailable.");
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set("Cache-Control", "no-store");
  responseHeaders.delete("set-cookie");
  if (visitor.token) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    responseHeaders.set(
      "set-cookie",
      `${AGENT_VISITOR_COOKIE}=${visitor.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${AGENT_VISITOR_MAX_AGE}${secure}`,
    );
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
