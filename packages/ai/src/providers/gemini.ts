import type { AiCompletionRequest, AiProvider } from "../types.js";
import { AiProviderError } from "../types.js";

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string; status?: string };
}

export function createGeminiProvider(options: GeminiProviderOptions): AiProvider {
  return {
    name: "gemini",
    isConfigured() {
      return options.apiKey.length > 0;
    },
    async complete(request: AiCompletionRequest): Promise<string> {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        options.model,
      )}:generateContent?key=${encodeURIComponent(options.apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? options.timeoutMs);
      try {
        const response = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${request.system}\n\n${request.user}` }] }],
            generationConfig: {
              maxOutputTokens: request.maxTokens ?? 220,
              temperature: request.temperature ?? 0.5,
            },
          }),
        });
        const payload = (await response.json().catch(() => null)) as GeminiResponse | null;
        if (!response.ok) {
          throw new AiProviderError(
            "gemini",
            response.status === 429 ? "quota" : "http",
            `Gemini responded with status ${response.status}${payload?.error?.message ? `: ${payload.error.message}` : ""}`,
            response.status,
          );
        }
        const text = (payload?.candidates?.[0]?.content?.parts ?? [])
          .map((part) => part.text ?? "")
          .join("")
          .trim();
        if (text.length === 0) {
          throw new AiProviderError("gemini", "parse", "Gemini returned an empty completion");
        }
        return text;
      } catch (error) {
        if (error instanceof AiProviderError) {
          throw error;
        }
        if (error instanceof Error && error.name === "AbortError") {
          throw new AiProviderError("gemini", "timeout", "Gemini request timed out");
        }
        throw new AiProviderError("gemini", "network", `Gemini request failed: ${String(error)}`);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
