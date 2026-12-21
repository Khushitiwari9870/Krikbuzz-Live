import { AiOrchestrator } from "./orchestrator.js";
import { createGeminiProvider } from "./providers/gemini.js";
import { createOpenRouterProvider } from "./providers/openrouter.js";
import type { AiTask } from "./types.js";

export interface AiEnvironmentOptions {
  openRouterApiKey: string;
  geminiApiKey: string;
  commentaryModel: string;
  askModel: string;
  moderationModel: string;
  summaryModel: string;
  geminiModel: string;
  timeoutMs: number;
  maxConsecutiveFailures: number;
  circuitCooldownMs: number;
  quotaCooldownMs: number;
}

export function createOrchestratorFromEnv(options: AiEnvironmentOptions): AiOrchestrator {
  const models: Record<AiTask, string> = {
    commentary: options.commentaryModel,
    ask: options.askModel,
    moderation: options.moderationModel,
    summary: options.summaryModel,
  };
  const providers = [
    createOpenRouterProvider({
      apiKey: options.openRouterApiKey,
      models,
      timeoutMs: options.timeoutMs,
    }),
    createGeminiProvider({
      apiKey: options.geminiApiKey,
      model: options.geminiModel,
      timeoutMs: options.timeoutMs,
    }),
  ];
  return new AiOrchestrator(providers, {
    maxConsecutiveFailures: options.maxConsecutiveFailures,
    circuitCooldownMs: options.circuitCooldownMs,
    quotaCooldownMs: options.quotaCooldownMs,
  });
}
