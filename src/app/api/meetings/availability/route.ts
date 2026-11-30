import { isSameOrigin, noStoreJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !isSameOrigin(request))
  ) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  return noStoreJson(
    { error: "Meeting scheduling is not available yet." },
    { status: 503 },
  );
}
