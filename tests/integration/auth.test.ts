import { afterAll, describe, expect, it } from "vitest";
import { apiFetch, createFan, json, uniqueEmail, type TestUser } from "./helpers.js";

const createdUsers: string[] = [];

afterAll(async () => {
  void createdUsers;
});

describe("authentication", () => {
  it("signs up a new fan and returns a bearer token", async () => {
    const email = uniqueEmail("auth");
    const response = await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123", name: "Auth Test" }),
    });
    expect(response.status).toBe(201);
    const payload = await json<{ token: string; user: { id: string; email: string; name: string; role: string } }>(response);
    expect(typeof payload.token).toBe("string");
    expect(payload.token.length).toBeGreaterThan(20);
    expect(payload.user.email).toBe(email);
    expect(payload.user.name).toBe("Auth Test");
    expect(payload.user.role).toBe("FAN");
    createdUsers.push(payload.user.id);
  });

  it("rejects duplicate signup with conflict", async () => {
    const email = uniqueEmail("dup");
    const first = await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123", name: "Dup Fan" }),
    });
    expect(first.status).toBe(201);
    const second = await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123", name: "Dup Fan" }),
    });
    expect(second.status).toBe(409);
  });

  it("rejects invalid signup input", async () => {
    const invalid = await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email: "not-an-email", password: "short", name: "" }),
    });
    expect(invalid.status).toBe(400);
  });

  it("logs in with correct credentials", async () => {
    const email = uniqueEmail("login");
    await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123", name: "Login Fan" }),
    });
    const response = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123" }),
    });
    expect(response.status).toBe(200);
    const payload = await json<{ token: string; user: { email: string } }>(response);
    expect(payload.token).toBeTypeOf("string");
    expect(payload.user.email).toBe(email);
  });

  it("rejects wrong password with 401", async () => {
    const email = uniqueEmail("badpass");
    await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password: "StrongPass123", name: "Bad Pass" }),
    });
    const response = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password: "WrongPassword1" }),
    });
    expect(response.status).toBe(401);
  });

  it("protects the profile endpoint", async () => {
    const missing = await apiFetch("/users/me");
    expect(missing.status).toBe(401);
    const invalid = await apiFetch("/users/me", { token: "not-a-real-token" });
    expect(invalid.status).toBe(401);
  });

  it("returns the authenticated profile", async () => {
    const fan = await createFan("profile");
    const response = await apiFetch("/users/me", { token: fan.token });
    expect(response.status).toBe(200);
    const payload = await json<{ user: { id: string; email: string } }>(response);
    expect(payload.user.id).toBe(fan.userId);
    expect(payload.user.email).toBe(fan.email);
  });

  it("does not let a fan promote themselves to admin", async () => {
    const fan = await createFan("role");
    const smuggled = await apiFetch("/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        email: uniqueEmail("smuggle"),
        password: "StrongPass123",
        name: "Smuggler",
        role: "ADMIN",
      }),
    });
    const payload = smuggled.headers.get("content-type");
    expect(payload).toContain("application/json");
    const body = smuggled.status === 201 ? await json<{ user: { role: string } }>(smuggled) : null;
    expect(body?.user.role ?? "FAN").toBe("FAN");
    const simulate = await apiFetch("/matches/demo/simulate", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ action: "advance" }),
    });
    expect(simulate.status).toBe(403);
  });

  it("lets the allowlisted admin account use protected endpoints", async () => {
    const adminEmail = process.env.ADMIN_EMAIL ?? "khushitiwari9870@gmail.com";
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      console.warn("ADMIN_PASSWORD not provided, skipping admin access test");
      return;
    }
    const login = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    expect(login.status).toBe(200);
    const { token, user } = await json<{ token: string; user: { role: string } }>(login);
    expect(user.role).toBe("ADMIN");
    const simulate = await apiFetch("/matches/demo/simulate", {
      method: "POST",
      token,
      body: JSON.stringify({ action: "resume" }),
    });
    expect(simulate.status).toBe(202);
  });
});
