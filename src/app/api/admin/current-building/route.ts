import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { currentBuildingSchema } from "@/lib/validation";
import { isAdminRequest } from "@/server/auth";
import { saveCurrentlyBuilding } from "@/server/data";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  if (!isAdminRequest(request)) {
    return noStoreJson({ error: "Authentication required." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  try {
    const rateLimit = await consumeRateLimit(`admin-settings:${getClientIp(request)}`, 30, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const body = await readJsonBody(request);
    const parsed = currentBuildingSchema.safeParse(body);
    if (!parsed.success) {
      return noStoreJson({ error: "Invalid current-work details." }, { status: 400 });
    }

    const currentBuilding = await saveCurrentlyBuilding(parsed.data);
    return noStoreJson({ ok: true, currentBuilding });
  } catch (error) {
    console.error("Unable to update current-work details.", error);
    return noStoreJson({ error: "Unable to save current-work details." }, { status: 503 });
  }
}
