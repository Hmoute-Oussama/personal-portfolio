import { isSameOrigin, noStoreJson } from "@/lib/http";
import { deleteAllVisitorSessions, maybeSignNewVisitor } from "@/server/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  const { key } = maybeSignNewVisitor(request);
  deleteAllVisitorSessions(key);

  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "set-cookie": `agent_visitor=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`,
    },
  });
}
