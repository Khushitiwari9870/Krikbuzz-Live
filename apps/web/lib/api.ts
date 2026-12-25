import type { BallPayload, ChatMessagePayload, LeaderboardEntryPayload, MatchSummaryPayload, PredictionPayload, ScoreboardPayload, InningsSummaryPayload } from "@krikbuzz/shared";

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080/api";
export const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8080/ws";
export const MATCH_ID = "demo";

const TOKEN_KEY = "krikbuzz-token";
const USER_KEY = "krikbuzz-user";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "FAN" | "ADMIN";
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function storeSession(token: string, user: AuthUser): void {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit, options?: { auth?: boolean }): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options?.auth !== false) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...init?.headers },
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(response.status, payload?.message ?? `Request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

export const api = {
  health: () => request<{ status: string }>("/health", { method: "GET" }, { auth: false }),
  signup: (body: { email: string; password: string; name: string }) =>
    request<{ token: string; user: AuthUser }>("/auth/signup", { method: "POST", body: JSON.stringify(body) }, { auth: false }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/auth/login", { method: "POST", body: JSON.stringify(body) }, { auth: false }),
  me: () => request<{ user: AuthUser }>("/users/me", { method: "GET" }),
  matches: () => request<{ matches: MatchSummaryPayload[] }>("/matches", { method: "GET" }, { auth: false }),
  matchState: () =>
    request<{ scoreboard: ScoreboardPayload; balls: BallPayload[]; summary: InningsSummaryPayload | null }>(
      `/matches/${MATCH_ID}/state`,
      { method: "GET" },
      { auth: false },
    ),
  balls: (since: number) => request<{ balls: BallPayload[]; hasMore: boolean }>(`/matches/${MATCH_ID}/balls?since=${since}`, { method: "GET" }, { auth: false }),
  chatHistory: (limit: number) => request<{ messages: ChatMessagePayload[] }>(`/matches/${MATCH_ID}/chat?limit=${limit}`, { method: "GET" }, { auth: false }),
  sendChat: (text: string) => request<{ message: ChatMessagePayload }>(`/matches/${MATCH_ID}/chat`, { method: "POST", body: JSON.stringify({ text }) }),
  leaderboard: () => request<{ leaderboard: LeaderboardEntryPayload[] }>(`/matches/${MATCH_ID}/leaderboard`, { method: "GET" }, { auth: false }),
  upcomingPrediction: () => request<{ prediction: PredictionPayload | null; upcomingOver: number | null }>(`/matches/${MATCH_ID}/predictions/upcoming`, { method: "GET" }),
  myPredictions: () => request<{ predictions: PredictionPayload[] }>(`/matches/${MATCH_ID}/predictions/mine`, { method: "GET" }),
  submitPrediction: (body: { innings: number; over: number; bucket: string }) =>
    request<{ prediction: PredictionPayload }>(`/matches/${MATCH_ID}/predictions`, { method: "POST", body: JSON.stringify(body) }),
  ask: (question: string) => request<{ answer: string }>(`/matches/${MATCH_ID}/ask`, { method: "POST", body: JSON.stringify({ question }) }),
  simulate: (body: { action: string; intervalMs?: number }) =>
    request<{ accepted: boolean; action: string }>(`/matches/${MATCH_ID}/simulate`, { method: "POST", body: JSON.stringify(body) }),
  pushConfig: () => request<{ publicKey: string }>("/push/config", { method: "GET" }, { auth: false }),
  pushSubscribe: (body: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    request<{ subscribed: boolean; endpoint: string }>("/push/subscribe", { method: "POST", body: JSON.stringify(body) }),
  pushUnsubscribe: (endpoint: string) =>
    request<{ subscribed: boolean; removed: number }>("/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint }) }),
};
