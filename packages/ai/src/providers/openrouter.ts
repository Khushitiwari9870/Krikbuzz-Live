import type { AiCompletionRequest, AiProvider } from "../types.js";
import { AiProviderError } from "../types.js";

export interface OpenRouterProviderOptions {
  apiKey: string;
  models: Record<string, string>;
  timeoutMs: number;
}

export function createOpenRouterProvider(options: OpenRouterProviderOptions): AiProvider {
  return {
    name: "openrouter",
    isConfigured() {
      return options.apiKey.length > 0;
    },
    async complete(request: AiCompletionRequest): Promise<string> {
      const model = options.models[request.task] ?? options.models.commentary ?? "";
      if (!model) {
        throw new AiProviderError("openrouter", "parse", "No model configured for task");
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? options.timeoutMs);
      try {
        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${options.apiKey}`,
            "X-Title": "Krikbuzz Live",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.user },
            ],
            max_tokens: request.maxTokens ?? 220,
            temperature: request.temperature ?? 0.5,
            reasoning: { enabled: false },
          }),
        });
        if (!response.ok) {
          const retryAfterHeader = response.headers.get("retry-after");
          const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : undefined;
          throw new AiProviderError(
            "openrouter",
            response.status === 429 ? "quota" : "http",
            `OpenRouter responded with status ${response.status}`,
            response.status,
            Number.isFinite(retryAfterMs) ? retryAfterMs : undefined,
          );
        }
        const payload = (await response.json()) as {
          choices?: Array<{ message?: { content?: string | null } }>;
        };
        const content = payload.choices?.[0]?.message?.content ?? "";
        if (typeof content !== "string" || content.trim().length === 0) {
          throw new AiProviderError("openrouter", "parse", "OpenRouter returned an empty completion");
        }
        return content.trim();
      } catch (error) {
        if (error instanceof AiProviderError) {
          throw error;
        }
        if (error instanceof Error && error.name === "AbortError") {
          throw new AiProviderError("openrouter", "timeout", "OpenRouter request timed out");
        }
        throw new AiProviderError("openrouter", "network", `OpenRouter request failed: ${String(error)}`);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
