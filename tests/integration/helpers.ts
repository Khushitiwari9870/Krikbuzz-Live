import { config } from "dotenv";

for (const path of [`${process.cwd()}/../../.env`, `${process.cwd()}/../.env`, `${process.cwd()}/.env`]) {
  config({ path, quiet: true });
}

export const API_BASE = process.env.KRIKBUZZ_API_BASE ?? "https://api-production-9ecb7637.up.railway.app/api";
export const WS_BASE = API_BASE.replace(/^http/, "ws").replace(/\/api$/, "/ws");

export interface TestUser {
  email: string;
  password: string;
  name: string;
  token: string;
  userId: string;
}

export async function apiFetch(path: string, init?: RequestInit & { token?: string }): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init?.token) {
    headers.Authorization = `Bearer ${init.token}`;
  }
  return fetch(`${API_BASE}${path}`, { ...init, headers: { ...headers, ...init?.headers } });
}

export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export function uniqueEmail(prefix: string): string {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return `${prefix}-${stamp}@krikbuzz.test`;
}

export async function createFan(prefix = "fan"): Promise<TestUser> {
  const email = uniqueEmail(prefix);
  const password = `Cricket-${Math.random().toString(36).slice(2, 10)}!`;
  const name = `${prefix === "admin" ? "Admin" : "Fan"} ${stamp()}`;
  const signup = await apiFetch("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password, name }),
  });
  if (signup.status !== 201) {
    throw new Error(`fan signup failed with ${signup.status}`);
  }
  const payload = await json<{ token: string; user: { id: string } }>(signup);
  return { email, password, name, token: payload.token, userId: payload.user.id };
}

function stamp(): string {
  return Date.now().toString(36);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
