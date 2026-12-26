import { createOrchestratorFromEnv } from "@krikbuzz/ai";
import type { AiOrchestrator } from "@krikbuzz/ai";
import { env } from "./config/env.js";

const globalForAi = globalThis as unknown as { krikbuzzWorkerOrchestrator?: AiOrchestrator };

export const orchestrator: AiOrchestrator =
  globalForAi.krikbuzzWorkerOrchestrator ??
  createOrchestratorFromEnv({
    openRouterApiKey: env.OPENROUTER_API_KEY,
    geminiApiKey: env.GEMINI_API_KEY,
    commentaryModel: env.AI_COMMENTARY_MODEL,
    askModel: env.AI_ASK_MODEL,
    moderationModel: env.AI_MODERATION_MODEL,
    summaryModel: env.AI_SUMMARY_MODEL,
    geminiModel: env.GEMINI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
    maxConsecutiveFailures: env.AI_MAX_CONSECUTIVE_FAILURES,
    circuitCooldownMs: env.AI_CIRCUIT_COOLDOWN_MS,
    quotaCooldownMs: 60 * 60 * 1000,
    providerOrder: env.AI_PROVIDER_ORDER,
  });

if (process.env.NODE_ENV !== "production") {
  globalForAi.krikbuzzWorkerOrchestrator = orchestrator;
}
