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
