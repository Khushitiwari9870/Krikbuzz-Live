import { describe, expect, it } from "vitest";
import { apiFetch, createFan, json, sleep } from "./helpers.js";

describe("chat moderation and rate limiting", () => {
  it("rejects unauthenticated chat messages", async () => {
    const response = await apiFetch("/matches/demo/chat", {
      method: "POST",
      body: JSON.stringify({ text: "hello everyone" }),
    });
    expect(response.status).toBe(401);
  });

  it("stores and lists chat messages for the match", async () => {
    const fan = await createFan("chat");
    const text = `Krikbuzz test ${Date.now()}`;
    const send = await apiFetch("/matches/demo/chat", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ text }),
    });
    expect(send.status).toBe(201);
    const payload = await json<{ message: { id: string; text: string; user: { id: string } } }>(send);
    expect(payload.message.text).toBe(text);
    expect(payload.message.user.id).toBe(fan.userId);

    const history = await apiFetch("/matches/demo/chat?limit=100");
    const list = await json<{ messages: Array<{ id: string; text: string }> }>(history);
    const found = list.messages.some((message) => message.text === text);
    expect(found).toBe(true);
  });

  it("blocks abusive messages with 422 and keeps them invisible", async () => {
    const fan = await createFan("mod");
    const abusive = await apiFetch("/matches/demo/chat", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ text: "you absolute motherfucker" }),
    });
    expect(abusive.status).toBe(422);
    const marker = `krkz${Math.random().toString(36).slice(2, 8)}`;
    const cleanPost = await apiFetch("/matches/demo/chat", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ text: `that cover drive felt ${marker} good to watch, top knock` }),
    });
    expect(cleanPost.status).toBe(201);
    const history = await apiFetch("/matches/demo/chat?limit=100");
    const list = await json<{ messages: Array<{ text: string }> }>(history);
    expect(list.messages.some((message) => message.text.includes("motherfucker"))).toBe(false);
    expect(list.messages.some((message) => message.text.includes(marker))).toBe(true);
  });

  it("enforces five messages per ten seconds per user", async () => {
    const fan = await createFan("rate");
    const statuses: number[] = await Promise.all(
      Array.from({ length: 7 }).map((_, index) =>
        apiFetch("/matches/demo/chat", {
          method: "POST",
          token: fan.token,
          body: JSON.stringify({ text: `burst ${index} at ${Date.now()}` }),
        }).then((response) => response.status),
      ),
    );
    const accepted = statuses.filter((status) => status === 201).length;
    const rejected = statuses.filter((status) => status === 429).length;
    expect(accepted).toBeLessThanOrEqual(5);
    expect(accepted).toBeGreaterThanOrEqual(3);
    expect(rejected).toBeGreaterThanOrEqual(1);
    expect(statuses.every((status) => status === 201 || status === 429)).toBe(true);
  }, 60000);

  it("allows chat again after the window passes", async () => {
    const fan = await createFan("window");
    for (let index = 0; index < 6; index += 1) {
      await apiFetch("/matches/demo/chat", {
        method: "POST",
        token: fan.token,
        body: JSON.stringify({ text: `pre-window ${index}` }),
      });
    }
    await sleep(13000);
    const response = await apiFetch("/matches/demo/chat", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ text: "fresh window message" }),
    });
    expect(response.status).toBe(201);
  }, 90000);

  it("rejects oversized messages", async () => {
    const fan = await createFan("size");
    const response = await apiFetch("/matches/demo/chat", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ text: "x".repeat(400) }),
    });
    expect(response.status).toBe(400);
  });
});
