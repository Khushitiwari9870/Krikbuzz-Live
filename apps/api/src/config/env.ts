import { config } from "dotenv";

for (const path of [`${process.cwd()}/../../.env`, `${process.cwd()}/../.env`, `${process.cwd()}/.env`]) {
  config({ path, quiet: true });
}

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().min(1, "DIRECT_URL is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  ADMIN_EMAILS: z.string().default(""),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  API_PUBLIC_URL: z.string().default("http://localhost:8080"),
  APP_URL: z.string().default("http://localhost:3000"),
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
  WS_MAX_CLIENTS: z.coerce.number().int().min(10).max(200000).default(10000),
  WS_PER_IP_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
  WS_HEARTBEAT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
  WS_BUFFER_LIMIT_BYTES: z.coerce.number().int().min(65536).max(100000000).default(1048576),
  MATCH_OVERS_LIMIT: z.coerce.number().int().min(1).max(50).default(20),
  BALL_INTERVAL_MS: z.coerce.number().int().min(1000).max(3000).default(2800),
  ASK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
  VAPID_PUBLIC_KEY: z.string().default(""),
});

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);

export const corsOrigins = env.CORS_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

export const adminEmails = env.ADMIN_EMAILS.split(",")
  .map((email) => email.trim().toLowerCase())
  .filter((email) => email.length > 0);
