import { isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { meetingCancelSchema } from "@/lib/validation";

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

  return noStoreJson(
    { error: "Meeting scheduling is not available yet." },
    { status: 503 },
  );
}
