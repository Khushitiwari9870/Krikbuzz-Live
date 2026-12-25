import { z } from "zod";
import { PREDICTION_BUCKETS } from "./types.js";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));

export const signupSchema = z.object({
  email: emailField,
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(200),
  bucket: z.enum(PREDICTION_BUCKETS),
});

export const chatSchema = z.object({
  text: z
    .string()
    .transform((value) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""))
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .refine((value) => value.length >= 1 && value.length <= 300, {
      message: "Message must be between 1 and 300 characters",
    }),
});

export const askSchema = z.object({
  question: z.string().trim().min(3, "Question must be at least 3 characters").max(500),
});

export const simulateSchema = z
  .object({
    action: z.enum(["advance", "pause", "resume"]).default("advance"),
    intervalMs: z.number().int().min(1000).max(3000).optional(),
  })
  .default({ action: "advance" });

export const pushSubscribeSchema = z.object({
  endpoint: z.url().max(2048),
  keys: z.object({
    p256dh: z.string().min(16).max(256),
    auth: z.string().min(4).max(256),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.url().max(2048),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PredictionInput = z.infer<typeof predictionSchema>;
export type ChatInput = z.infer<typeof chatSchema>;
export type AskInput = z.infer<typeof askSchema>;
export type SimulateInput = z.infer<typeof simulateSchema>;
export type PushSubscribeInput = z.infer<typeof pushSubscribeSchema>;
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeSchema>;
