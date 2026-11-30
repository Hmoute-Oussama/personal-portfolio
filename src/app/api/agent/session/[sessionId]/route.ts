import { isSameOrigin, noStoreJson } from "@/lib/http";
import { sessionIdSchema } from "@/lib/validation";
import { AgentProxyError, callAgent } from "@/server/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ sessionId: string }> };

export async function GET(request: Request, context: RouteContext) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !isSameOrigin(request))
  ) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { sessionId } = await context.params;
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return noStoreJson({ error: "Invalid conversation." }, { status: 400 });
  }
  try {
    return await callAgent(request, `/api/agent/sessions/${sessionId}`);
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    return noStoreJson({ error: "The conversation could not be loaded." }, { status: 503 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { sessionId } = await context.params;
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return noStoreJson({ error: "Invalid conversation." }, { status: 400 });
  }
  try {
    return await callAgent(request, `/api/agent/sessions/${sessionId}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    return noStoreJson({ error: "The conversation could not be deleted." }, { status: 503 });
  }
}
