export type AiTask = "commentary" | "ask" | "moderation" | "summary";

export interface AiCompletionRequest {
  task: AiTask;
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  validate?: (text: string) => boolean;
}

export interface AiCompletionResult {
  text: string;
  provider: string;
}

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
  complete(request: AiCompletionRequest): Promise<string>;
}

export type AiFailureKind = "timeout" | "http" | "quota" | "network" | "parse";

export class AiProviderError extends Error {
  public readonly kind: AiFailureKind;
  public readonly provider: string;
  public readonly status?: number;
  public readonly retryAfterMs?: number;

  constructor(provider: string, kind: AiFailureKind, message: string, status?: number, retryAfterMs?: number) {
    super(message);
    this.provider = provider;
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export class AiUnavailableError extends Error {
  public readonly attempts: ReadonlyArray<{ provider: string; reason: string }>;

  constructor(attempts: ReadonlyArray<{ provider: string; reason: string }>) {
    super("No AI provider is currently available");
    this.attempts = attempts;
  }
}

export interface CircuitState {
  failures: number;
  openUntil: number;
}

export interface CommentFacts {
  seq: number;
  ballLabel: string;
  event: string;
  runsBat: number;
  runsExtra: number;
  batsman: string;
  bowler: string;
  wicketType: string | null;
  teamRuns: number;
  teamWickets: number;
  legalBalls: number;
  battingTeam: string;
  bowlingTeam: string;
}
