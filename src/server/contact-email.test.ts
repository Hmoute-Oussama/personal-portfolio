import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isContactEmailConfigured, sendContactEmail } from "./contact-email";

const original = {
  apiKey: process.env.RESEND_API_KEY,
  to: process.env.CONTACT_TO_EMAIL,
  from: process.env.CONTACT_FROM_EMAIL,
};

beforeEach(() => {
  process.env.RESEND_API_KEY = "test-api-key";
  process.env.CONTACT_TO_EMAIL = "owner@example.com";
  process.env.CONTACT_FROM_EMAIL = "Portfolio <sender@example.com>";
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [key, value] of Object.entries({
    RESEND_API_KEY: original.apiKey,
    CONTACT_TO_EMAIL: original.to,
    CONTACT_FROM_EMAIL: original.from,
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("contact email", () => {
  it("requires all delivery configuration", () => {
    expect(isContactEmailConfigured()).toBe(true);
    delete process.env.RESEND_API_KEY;
    expect(isContactEmailConfigured()).toBe(false);
  });

  it("sends escaped HTML through Resend without exposing the key to the client", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    await sendContactEmail({
      name: "Taylor <script>",
      email: "taylor@example.com",
      subject: "Hello",
      message: "A message with <b>markup</b> & details.",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(options.headers.Authorization).toBe("Bearer test-api-key");
    const payload = JSON.parse(options.body);
    expect(payload.to).toEqual(["owner@example.com"]);
    expect(payload.reply_to).toBe("taylor@example.com");
    expect(payload.html).toContain("&lt;script&gt;");
    expect(payload.html).toContain("&lt;b&gt;markup&lt;/b&gt; &amp; details.");
    expect(payload.html).not.toContain("<script>");
  });

  it("rejects failed provider responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    await expect(sendContactEmail({
      name: "Taylor",
      email: "taylor@example.com",
      subject: "Hello",
      message: "A sufficiently long contact message for delivery.",
    })).rejects.toThrow("Email delivery failed");
  });
});
