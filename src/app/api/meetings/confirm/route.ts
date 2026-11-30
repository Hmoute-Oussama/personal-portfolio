import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { meetingConfirmSchema } from "@/lib/validation";
import { AgentProxyError, callAgent } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const parsed = meetingConfirmSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check the confirmation details." },
      { status: 400 },
    );
  }

  try {
    const rateLimit = await consumeRateLimit(`meeting-confirm:${getClientIp(request)}`, 10, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    return await callAgent(request, "/api/meetings/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Meeting confirmation failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The meeting confirmation could not be processed." }, { status: 503 });
  }
}
