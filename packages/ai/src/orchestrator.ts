import type { AiCompletionRequest, AiCompletionResult, AiProvider } from "./types.js";
import { AiProviderError, AiUnavailableError, type CircuitState } from "./types.js";

export interface OrchestratorOptions {
  maxConsecutiveFailures: number;
  circuitCooldownMs: number;
  quotaCooldownMs: number;
}

export class AiOrchestrator {
  private readonly providers: AiProvider[];
  private readonly options: OrchestratorOptions;
  private readonly circuits = new Map<string, CircuitState>();

  constructor(providers: AiProvider[], options: OrchestratorOptions) {
    this.providers = providers;
    this.options = options;
  }

  providerNames(): string[] {
    return this.providers.map((provider) => provider.name);
  }

  async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    const attempts: Array<{ provider: string; reason: string }> = [];
    const now = Date.now();
    for (const provider of this.providers) {
      if (!provider.isConfigured()) {
        attempts.push({ provider: provider.name, reason: "not configured" });
        continue;
      }
      const circuit = this.circuits.get(provider.name);
      if (circuit && circuit.openUntil > now) {
        attempts.push({
          provider: provider.name,
          reason: `circuit open for another ${Math.ceil((circuit.openUntil - now) / 1000)}s`,
        });
        continue;
      }
      try {
        const text = await provider.complete(request);
        if (request.validate && !request.validate(text)) {
          attempts.push({ provider: provider.name, reason: "unusable output" });
          continue;
        }
        this.circuits.set(provider.name, { failures: 0, openUntil: 0 });
        return { text, provider: provider.name };
      } catch (error) {
        const providerError = error instanceof AiProviderError ? error : null;
        this.recordFailure(provider.name, providerError);
        attempts.push({
          provider: provider.name,
          reason: providerError
            ? `${providerError.kind}: ${providerError.message}`
            : error instanceof Error
              ? error.message
              : String(error),
        });
      }
    }
    throw new AiUnavailableError(attempts);
  }

  private recordFailure(name: string, error: AiProviderError | null): void {
    const circuit = this.circuits.get(name) ?? { failures: 0, openUntil: 0 };
    circuit.failures += 1;
    if (error?.kind === "quota") {
      const retryAfter = error.retryAfterMs ?? this.options.quotaCooldownMs;
      circuit.openUntil = Date.now() + retryAfter;
      circuit.failures = 0;
    } else if (circuit.failures >= this.options.maxConsecutiveFailures) {
      circuit.openUntil = Date.now() + this.options.circuitCooldownMs;
      circuit.failures = 0;
    }
    this.circuits.set(name, circuit);
  }
}
