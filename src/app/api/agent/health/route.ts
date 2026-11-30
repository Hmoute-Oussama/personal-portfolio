import { isSameOrigin, noStoreJson } from "@/lib/http";
import { getAgentHealth } from "@/server/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !isSameOrigin(request))
  ) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }
  return noStoreJson(getAgentHealth());
}
