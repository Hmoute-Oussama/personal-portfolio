import { randomUUID } from "node:crypto";
import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { idempotencyKeySchema, meetingRequestSchema } from "@/lib/validation";
import { AgentProxyError, callAgent } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const parsed = meetingRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check the meeting details." },
      { status: 400 },
    );
  }

  const suppliedKey = request.headers.get("idempotency-key");
  const idempotencyKey = suppliedKey || randomUUID();
  if (!idempotencyKeySchema.safeParse(idempotencyKey).success) {
    return noStoreJson({ error: "Invalid idempotency key." }, { status: 400 });
  }

  try {
    const rateLimit = await consumeRateLimit(`meeting-request:${getClientIp(request)}`, 5, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many meeting requests. Please try again later." }, { status: 429 });
    }

    return await callAgent(request, "/api/meetings/request", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Meeting request failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The meeting request could not be processed." }, { status: 503 });
  }
}
