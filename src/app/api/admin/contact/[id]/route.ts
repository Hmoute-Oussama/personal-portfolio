import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { contactMessages } from "@/lib/db/schema";
import { isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { contactActionSchema } from "@/lib/validation";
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
    return noStoreJson({ error: "Message not found." }, { status: 404 });
  }

  const body = await readJsonBody(request);
  const parsed = contactActionSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreJson({ error: "Invalid message status." }, { status: 400 });
  }

  const updated = await getDb()
    .update(contactMessages)
    .set({ status: parsed.data.status })
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });

  if (!updated.length) {
    return noStoreJson({ error: "Message not found." }, { status: 404 });
  }
  return noStoreJson({ ok: true, status: parsed.data.status });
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
    return noStoreJson({ error: "Message not found." }, { status: 404 });
  }

  const deleted = await getDb()
    .delete(contactMessages)
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });

  if (!deleted.length) {
    return noStoreJson({ error: "Message not found." }, { status: 404 });
  }
  return noStoreJson({ ok: true });
}
