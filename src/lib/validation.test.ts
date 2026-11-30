import { describe, expect, it } from "vitest";
import {
  agentMessageSchema,
  agentSessionRequestSchema,
  contactSchema,
  currentBuildingSchema,
  loginSchema,
  meetingCancelSchema,
  meetingConfirmSchema,
  meetingRequestSchema,
  recommendationSchema,
  sessionIdSchema,
} from "./validation";

describe("recommendationSchema", () => {
  it("accepts a valid submission and normalizes surrounding whitespace", () => {
    const result = recommendationSchema.parse({
      name: "  Alex Morgan  ",
      title: "Technical Lead",
      content: "  Reliable delivery and clear technical decisions throughout the project.  ",
      relationship: "Manager",
      website: "",
    });
    expect(result.name).toBe("Alex Morgan");
    expect(result.content).toBe("Reliable delivery and clear technical decisions throughout the project.");
  });

  it("allows the honeypot to be populated for silent server-side rejection", () => {
    expect(recommendationSchema.safeParse({
      name: "Bot",
      content: "This is long enough to pass the normal content validation rules.",
      website: "https://spam.example",
    }).success).toBe(true);
  });

  it("rejects short content and oversized names", () => {
    expect(recommendationSchema.safeParse({ name: "X", content: "short" }).success).toBe(false);
    expect(recommendationSchema.safeParse({ name: "x".repeat(81), content: "A sufficiently long recommendation message." }).success).toBe(false);
  });
});

describe("contactSchema", () => {
  it("accepts valid contact details", () => {
    expect(contactSchema.safeParse({
      name: "Taylor",
      email: "taylor@example.com",
      subject: "Project collaboration",
      message: "I would like to discuss a backend systems collaboration.",
    }).success).toBe(true);
  });

  it("rejects invalid email addresses and short messages", () => {
    expect(contactSchema.safeParse({
      name: "Taylor",
      email: "not-an-email",
      subject: "Hello",
      message: "short",
    }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("requires a non-empty bounded password", () => {
    expect(loginSchema.safeParse({ password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ password: "x".repeat(201) }).success).toBe(false);
  });
});

describe("currentBuildingSchema", () => {
  it("accepts empty fields so the public section can be hidden", () => {
    expect(currentBuildingSchema.safeParse({ project: "", focus: "", learning: "", objective: "" }).success).toBe(true);
  });

  it("rejects oversized content", () => {
    expect(currentBuildingSchema.safeParse({
      project: "x".repeat(161),
      focus: "",
      learning: "",
      objective: "",
    }).success).toBe(false);
  });
});

describe("meeting schemas", () => {
  const validRequest = {
    full_name: "Test Visitor",
    email: "visitor@example.com",
    purpose: "Discuss a possible engineering collaboration.",
    meeting_type: "Introductory call",
    preferred_windows: [{
      start_at: "2026-12-07T09:00:00Z",
      end_at: "2026-12-07T12:00:00Z",
    }],
    time_zone: "UTC",
    duration_minutes: 30,
    consent: true,
  };

  it("accepts explicit consent and timezone-aware windows", () => {
    expect(meetingRequestSchema.safeParse(validRequest).success).toBe(true);
  });

  it("rejects missing consent, naive times, and inverted windows", () => {
    expect(meetingRequestSchema.safeParse({ ...validRequest, consent: false }).success).toBe(false);
    expect(meetingRequestSchema.safeParse({
      ...validRequest,
      preferred_windows: [{ start_at: "2026-12-07T09:00:00", end_at: "2026-12-07T12:00:00" }],
    }).success).toBe(false);
    expect(meetingRequestSchema.safeParse({
      ...validRequest,
      preferred_windows: [{ start_at: "2026-12-07T12:00:00Z", end_at: "2026-12-07T09:00:00Z" }],
    }).success).toBe(false);
  });

  it("requires a bounded idempotency key for confirmation", () => {
    expect(meetingConfirmSchema.safeParse({
      confirmation_token: "x".repeat(64),
      slot_id: "a".repeat(16),
      start_at: "2026-12-07T09:00:00Z",
      end_at: "2026-12-07T09:30:00Z",
      idempotency_key: "short",
      consent: true,
    }).success).toBe(false);
  });

  it("bounds cancellation reasons", () => {
    expect(meetingCancelSchema.safeParse({ reason: "Schedule conflict" }).success).toBe(true);
    expect(meetingCancelSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
  });
});

describe("agent schemas", () => {
  it("requires explicit consent before creating a session", () => {
    expect(agentSessionRequestSchema.safeParse({ consent: true }).success).toBe(true);
    expect(agentSessionRequestSchema.safeParse({ consent: false }).success).toBe(false);
    expect(agentSessionRequestSchema.safeParse({}).success).toBe(false);
  });

  it("trims and bounds visitor messages", () => {
    expect(agentMessageSchema.parse({ content: "  What is Oussama studying?  " })).toEqual({
      content: "What is Oussama studying?",
    });
    expect(agentMessageSchema.safeParse({ content: "   " }).success).toBe(false);
    expect(agentMessageSchema.safeParse({ content: "x".repeat(4001) }).success).toBe(false);
  });

  it("accepts only canonical UUID session identifiers", () => {
    expect(sessionIdSchema.safeParse("8db4f820-3c54-4fbb-a77d-9b02e4ebc812").success).toBe(true);
    expect(sessionIdSchema.safeParse("../../admin").success).toBe(false);
    expect(sessionIdSchema.safeParse("8db4f8203c544fbba77d9b02e4ebc812").success).toBe(false);
  });
});
