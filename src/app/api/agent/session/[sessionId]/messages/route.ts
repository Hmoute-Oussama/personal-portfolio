import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { agentMessageSchema, sessionIdSchema } from "@/lib/validation";
import { AgentProxyError, getSession, maybeSignNewVisitor, streamAgentResponse } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ sessionId: string }> };

export async function POST(request: Request, context: RouteContext) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { sessionId } = await context.params;
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return noStoreJson({ error: "Invalid conversation." }, { status: 400 });
  }
  const parsed = agentMessageSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson({ error: "Enter a message between 1 and 4,000 characters." }, { status: 400 });
  }

  try {
    try {
      const rateLimit = await consumeRateLimit(`agent-message:${getClientIp(request)}`, 30, 3600);
      if (!rateLimit.allowed) {
        return noStoreJson(
          { error: "Too many messages. Please try again later." },
          { status: 429 },
        );
      }
    } catch {
      // Rate limit DB unavailable — fail open so the agent still works.
    }

    const { key } = maybeSignNewVisitor(request);
    const session = getSession(sessionId, key);
    if (!session) {
      return noStoreJson({ error: "Conversation not found." }, { status: 404 });
    }

    const responseStream = await streamAgentResponse(session, parsed.data.content);

    return new Response(responseStream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Agent message failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The message could not be processed." }, { status: 503 });
  }
}
