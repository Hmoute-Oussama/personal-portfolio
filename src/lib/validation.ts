import { z } from "zod";

export const recommendationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().max(120).optional().or(z.literal("")),
  content: z.string().trim().min(20).max(1500),
  relationship: z.string().trim().max(120).optional().or(z.literal("")),
  website: z.string().max(200).optional(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(3).max(160),
  message: z.string().trim().min(20).max(3000),
  website: z.string().max(200).optional(),
});

export const loginSchema = z.object({
  password: z.string().min(1).max(200),
});

export const recommendationActionSchema = z.object({
  action: z.enum(["approve", "reject"]),
});

export const contactActionSchema = z.object({
  status: z.enum(["new", "read", "archived"]),
});

export const currentBuildingSchema = z.object({
  project: z.string().trim().max(160),
  focus: z.string().trim().max(240),
  learning: z.string().trim().max(240),
  objective: z.string().trim().max(300),
});

const offsetDateTimeSchema = z.string().refine((value) => {
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value);
}, "Meeting times must include a timezone offset.");

export const meetingRequestSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  organization: z.string().trim().max(160).optional().or(z.literal("")),
  purpose: z.string().trim().min(10).max(2000),
  meeting_type: z.string().trim().min(2).max(80),
  preferred_windows: z.array(z.object({
    start_at: offsetDateTimeSchema,
    end_at: offsetDateTimeSchema,
  })).min(1).max(3),
  time_zone: z.string().trim().min(1).max(64),
  duration_minutes: z.number().int().min(15).max(120).multipleOf(15),
  additional_info: z.string().trim().max(2000).optional().or(z.literal("")),
  consent: z.literal(true),
}).superRefine((value, context) => {
  for (const window of value.preferred_windows) {
    if (new Date(window.end_at) <= new Date(window.start_at)) {
      context.addIssue({
        code: "custom",
        path: ["preferred_windows"],
        message: "A preferred window must end after it starts.",
      });
    }
  }
});

export const meetingConfirmSchema = z.object({
  confirmation_token: z.string().min(20).max(4096),
  slot_id: z.string().regex(/^[a-f0-9]{16}$/),
  start_at: offsetDateTimeSchema,
  end_at: offsetDateTimeSchema,
  idempotency_key: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  consent: z.literal(true),
}).superRefine((value, context) => {
  if (new Date(value.end_at) <= new Date(value.start_at)) {
    context.addIssue({
      code: "custom",
      path: ["end_at"],
      message: "A confirmed slot must end after it starts.",
    });
  }
});

export const meetingCancelSchema = z.object({
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);

export const agentSessionRequestSchema = z.object({
  consent: z.literal(true),
});

export const agentMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

export const sessionIdSchema = z.string().uuid();
