import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { agentSessionRequestSchema } from "@/lib/validation";
import { AgentProxyError, callAgent } from "@/server/agent";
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
    const rateLimit = await consumeRateLimit(`agent-session:${getClientIp(request)}`, 10, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson(
        { error: "Too many new conversations. Please try again later." },
        { status: 429 },
      );
    }
    return await callAgent(request, "/api/agent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Agent session creation failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The conversation could not be started." }, { status: 503 });
  }
}
