import { isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { meetingConfirmSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const parsed = meetingConfirmSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check the confirmation details." },
      { status: 400 },
    );
  }

  return noStoreJson(
    { error: "Meeting scheduling is not available yet." },
    { status: 503 },
  );
}
