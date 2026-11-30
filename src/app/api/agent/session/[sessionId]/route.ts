import { isSameOrigin, noStoreJson } from "@/lib/http";
import { sessionIdSchema } from "@/lib/validation";
import { deleteSession, getSession, maybeSignNewVisitor } from "@/server/agent";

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
  const { key } = maybeSignNewVisitor(request);
  const session = getSession(sessionId, key);
  if (!session) {
    return noStoreJson({ error: "Conversation not found." }, { status: 404 });
  }
  return noStoreJson(session);
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { sessionId } = await context.params;
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return noStoreJson({ error: "Invalid conversation." }, { status: 400 });
  }
  const { key } = maybeSignNewVisitor(request);
  deleteSession(sessionId, key);
  return noStoreJson({ ok: true });
}
