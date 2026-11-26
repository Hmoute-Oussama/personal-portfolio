import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { recommendations } from "@/lib/db/schema";
import { isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { recommendationActionSchema } from "@/lib/validation";
import { isAdminRequest } from "@/server/auth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isAdminRequest(request)) {
    return noStoreJson({ error: "Authentication required." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return noStoreJson({ error: "Recommendation not found." }, { status: 404 });
  }

  const body = await readJsonBody(request);
  const parsed = recommendationActionSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreJson({ error: "Invalid moderation action." }, { status: 400 });
  }

  const status = parsed.data.action === "approve" ? "approved" : "rejected";
  const updated = await getDb()
    .update(recommendations)
    .set({ status, reviewedAt: new Date() })
    .where(eq(recommendations.id, id))
    .returning({ id: recommendations.id });

  if (!updated.length) {
    return noStoreJson({ error: "Recommendation not found." }, { status: 404 });
  }
  return noStoreJson({ ok: true, status });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isAdminRequest(request)) {
    return noStoreJson({ error: "Authentication required." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return noStoreJson({ error: "Recommendation not found." }, { status: 404 });
  }

  const deleted = await getDb()
    .delete(recommendations)
    .where(eq(recommendations.id, id))
    .returning({ id: recommendations.id });

  if (!deleted.length) {
    return noStoreJson({ error: "Recommendation not found." }, { status: 404 });
  }
  return noStoreJson({ ok: true });
}
