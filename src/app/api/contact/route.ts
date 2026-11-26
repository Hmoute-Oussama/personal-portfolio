import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { contactMessages } from "@/lib/db/schema";
import { getClientIp, isSameOrigin, noStoreJson, readJsonBody } from "@/lib/http";
import { contactSchema } from "@/lib/validation";
import { isContactEmailConfigured, sendContactEmail } from "@/server/contact-email";
import { consumeRateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const body = await readJsonBody(request);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message || "Please check your message." },
      { status: 400 },
    );
  }

  if (parsed.data.website) {
    return noStoreJson({ ok: true }, { status: 201 });
  }

  if (!isContactEmailConfigured()) {
    return noStoreJson({ error: "Contact delivery is not configured yet." }, { status: 503 });
  }

  try {
    const rateLimit = await consumeRateLimit(`contact:${getClientIp(request)}`, 5, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many messages. Please try again later." }, { status: 429 });
    }

    const [message] = await getDb()
      .insert(contactMessages)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning({ id: contactMessages.id });

    try {
      await sendContactEmail(parsed.data);
      await getDb()
        .update(contactMessages)
        .set({ deliveryStatus: "sent" })
        .where(eq(contactMessages.id, message.id));
      return noStoreJson({ ok: true }, { status: 201 });
    } catch (error) {
      await getDb()
        .update(contactMessages)
        .set({ deliveryStatus: "failed" })
        .where(eq(contactMessages.id, message.id));
      throw error;
    }
  } catch (error) {
    console.error("Unable to deliver contact message.", error);
    return noStoreJson({ error: "Your message could not be delivered. Please email me directly." }, { status: 502 });
  }
}
