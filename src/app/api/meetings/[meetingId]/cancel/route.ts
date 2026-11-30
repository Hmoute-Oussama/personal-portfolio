import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { meetingCancelSchema } from "@/lib/validation";
import { AgentProxyError, callAgent } from "@/server/agent";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ meetingId: string }> }) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { meetingId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(meetingId)) {
    return noStoreJson({ error: "Invalid meeting identifier." }, { status: 400 });
  }

  const parsed = meetingCancelSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson({ error: "Please check the cancellation details." }, { status: 400 });
  }

  try {
    const rateLimit = await consumeRateLimit(`meeting-cancel:${getClientIp(request)}`, 10, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    return await callAgent(request, `/api/meetings/${meetingId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (error instanceof AgentProxyError) {
      return noStoreJson({ error: error.message }, { status: error.status });
    }
    console.error("Meeting cancellation failed.", error instanceof Error ? error.name : "UnknownError");
    return noStoreJson({ error: "The meeting cancellation could not be processed." }, { status: 503 });
  }
}
