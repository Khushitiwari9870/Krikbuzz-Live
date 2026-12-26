import { config } from "dotenv";

for (const path of [`${process.cwd()}/../../.env`, `${process.cwd()}/../.env`, `${process.cwd()}/.env`]) {
  config({ path, quiet: true });
}

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.string().default("info"),
  WORKER_ID: z.string().default(`worker-${process.pid}`),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().min(1, "DIRECT_URL is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  OPENROUTER_API_KEY: z.string().default(""),
  GEMINI_API_KEY: z.string().default(""),
  AI_COMMENTARY_MODEL: z.string().default("nvidia/nemotron-3.5-lightning:free"),
  AI_ASK_MODEL: z.string().default("nvidia/nemotron-3-ultra-550b-a55b:free"),
  AI_MODERATION_MODEL: z.string().default("nvidia/nemotron-3.5-lightning:free"),
  AI_SUMMARY_MODEL: z.string().default("nvidia/nemotron-3-ultra-550b-a55b:free"),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  AI_PROVIDER_ORDER: z.string().default("gemini,openrouter"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  AI_MAX_CONSECUTIVE_FAILURES: z.coerce.number().int().min(1).max(20).default(3),
  AI_CIRCUIT_COOLDOWN_MS: z.coerce.number().int().min(1000).max(600000).default(60000),
  BALL_INTERVAL_MS: z.coerce.number().int().min(1000).max(3000).default(2800),
  MATCH_OVERS_LIMIT: z.coerce.number().int().min(1).max(50).default(20),
  LOCK_TTL_SECONDS: z.coerce.number().int().min(5).max(120).default(15),
  LOCK_RENEW_SECONDS: z.coerce.number().int().min(2).max(60).default(5),
  OUTBOX_SWEEP_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(3000),
  COMMENTARY_BATCH_SIZE: z.coerce.number().int().min(1).max(10).default(5),
  COMMENTARY_RATE_PER_MINUTE: z.coerce.number().int().min(1).max(200).default(60),
  COMMENTARY_AI_DAILY_BUDGET: z.coerce.number().int().min(1).max(1000).default(300),
  DEMO_MATCH_ID: z.string().default("demo"),
  VAPID_PUBLIC_KEY: z.string().default(""),
  VAPID_PRIVATE_KEY: z.string().default(""),
  VAPID_SUBJECT: z.string().default("mailto:admin@krikbuzz.live"),
  PUSH_BATCH_SIZE: z.coerce.number().int().min(1).max(200).default(20),
  PUSH_MAX_RECIPIENTS: z.coerce.number().int().min(1).max(200000).default(50000),
});

export type WorkerEnv = z.infer<typeof envSchema>;

export const env: WorkerEnv = envSchema.parse(process.env);
