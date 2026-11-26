import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { recommendationSchema } from "@/lib/validation";
import { getDb } from "@/lib/db";
import { recommendations } from "@/lib/db/schema";
import { consumeRateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const body = await readJsonBody(request);
  const parsed = recommendationSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check your submission." },
      { status: 400 },
    );
  }

  if (parsed.data.website) {
    return noStoreJson({ ok: true }, { status: 201 });
  }

  try {
    const rateLimit = await consumeRateLimit(`recommendation:${getClientIp(request)}`, 3, 86400);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many submissions. Please try again later." }, { status: 429 });
    }

    await getDb().insert(recommendations).values({
      name: parsed.data.name,
      title: parsed.data.title || null,
      content: parsed.data.content,
      relationship: parsed.data.relationship || null,
    });

    return noStoreJson({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Unable to submit recommendation.", error);
    return noStoreJson({ error: "Unable to submit your recommendation right now." }, { status: 503 });
  }
}
