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
  providerOrder: string;
}

export function createOrchestratorFromEnv(options: AiEnvironmentOptions): AiOrchestrator {
  const models: Record<AiTask, string> = {
    commentary: options.commentaryModel,
    ask: options.askModel,
    moderation: options.moderationModel,
    summary: options.summaryModel,
  };
  const available = new Map<string, () => ReturnType<typeof createOpenRouterProvider> | ReturnType<typeof createGeminiProvider>>();
  available.set("openrouter", () =>
    createOpenRouterProvider({
      apiKey: options.openRouterApiKey,
      models,
      timeoutMs: options.timeoutMs,
    }),
  );
  available.set("gemini", () =>
    createGeminiProvider({
      apiKey: options.geminiApiKey,
      model: options.geminiModel,
      timeoutMs: options.timeoutMs,
    }),
  );
  const names = options.providerOrder
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => available.has(name));
  for (const name of available.keys()) {
    if (!names.includes(name)) {
      names.push(name);
    }
  }
  const providers = names.map((name) => available.get(name)!());
  return new AiOrchestrator(providers, {
    maxConsecutiveFailures: options.maxConsecutiveFailures,
    circuitCooldownMs: options.circuitCooldownMs,
    quotaCooldownMs: options.quotaCooldownMs,
  });
}
