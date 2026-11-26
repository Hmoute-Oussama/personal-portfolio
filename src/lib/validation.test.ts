import { describe, expect, it } from "vitest";
import { contactSchema, currentBuildingSchema, loginSchema, recommendationSchema } from "./validation";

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
