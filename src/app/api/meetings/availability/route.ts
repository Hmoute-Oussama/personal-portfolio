import { getClientIp, isSameOrigin, noStoreJson } from "@/lib/http";
import { AgentProxyError, callAgent } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !isSameOrigin(request))
  ) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const confirmationToken = request.headers.get("x-meeting-confirmation");
  if (!confirmationToken) {
    return noStoreJson({ error: "Meeting confirmation is required." }, { status: 400 });
  }
  try {
    const rateLimit = await consumeRateLimit(`meeting-availability:${getClientIp(request)}`, 30, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }
    return await callAgent(request, "/api/meetings/availability", {
      method: "GET",
      headers: { "X-Meeting-Confirmation": confirmationToken },
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Meeting availability failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "Meeting availability is temporarily unavailable." }, { status: 503 });
  }
}
