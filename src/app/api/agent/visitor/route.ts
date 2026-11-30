import { isSameOrigin, noStoreJson } from "@/lib/http";
import { AgentProxyError, callAgent } from "@/server/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  try {
    const response = await callAgent(request, "/api/agent/visitor", { method: "DELETE" });
    if (response.ok) {
      const headers = new Headers(response.headers);
      headers.append(
        "set-cookie",
        `agent_visitor=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
      );
      return new Response(response.body, { status: response.status, headers });
    }
    return response;
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    return noStoreJson({ error: "Your data could not be erased safely." }, { status: 503 });
  }
}
