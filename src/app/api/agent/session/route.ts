import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { agentSessionRequestSchema } from "@/lib/validation";
import { createSession, maybeSignNewVisitor } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const parsed = agentSessionRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson({ error: "Conversation consent is required." }, { status: 400 });
  }

  try {
    try {
      const rateLimit = await consumeRateLimit(`agent-session:${getClientIp(request)}`, 10, 3600);
      if (!rateLimit.allowed) {
        return noStoreJson(
          { error: "Too many new conversations. Please try again later." },
          { status: 429 },
        );
      }
    } catch {
      // Rate limit DB unavailable — fail open so the agent still works.
    }

    const { key, cookieHeader } = maybeSignNewVisitor(request);
    const session = createSession(key);

    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    };
    if (cookieHeader) headers["set-cookie"] = cookieHeader;

    const { messages: _messages, ...rest } = session;
    return new Response(JSON.stringify(rest), { status: 200, headers });
  } catch (error) {
    console.error("Agent session creation failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The conversation could not be started." }, { status: 503 });
  }
}
