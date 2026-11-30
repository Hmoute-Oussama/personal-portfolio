import { isSameOrigin, noStoreJson } from "@/lib/http";
import { AgentProxyError, callAgent } from "@/server/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !isSameOrigin(request))
  ) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  try {
    return await callAgent(request, "/api/agent/health");
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    return noStoreJson({ error: "Assistant status is unavailable." }, { status: 503 });
  }
}
