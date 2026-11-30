import { isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { meetingRequestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const parsed = meetingRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check the meeting details." },
      { status: 400 },
    );
  }

  // Meeting scheduling requires the backend service, which is not currently deployed.
  return noStoreJson(
    { error: "Meeting scheduling is not available yet. Please reach out via the contact form." },
    { status: 503 },
  );
}
