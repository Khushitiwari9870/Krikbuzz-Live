import { describe, expect, it } from "vitest";
import { apiFetch, createFan, json } from "./helpers.js";

const endpoint = () => `https://fcm.googleapis.com/fcm/send/krikbuzz-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

describe("wicket push subscription endpoints", () => {
  it("exposes the vapid public key", async () => {
    const response = await apiFetch("/push/config");
    expect(response.status).toBe(200);
    const payload = await json<{ publicKey: string }>(response);
    expect(typeof payload.publicKey).toBe("string");
  });

  it("rejects unauthenticated subscriptions", async () => {
    const response = await apiFetch("/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: endpoint(), keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) } }),
    });
    expect(response.status).toBe(401);
  });

  it("rejects malformed subscription bodies", async () => {
    const fan = await createFan("push");
    const response = await apiFetch("/push/subscribe", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ endpoint: "not-a-url", keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) } }),
    });
    expect(response.status).toBe(400);
  });

  it("stores a subscription and accepts a resubscribe for the same endpoint", async () => {
    const fan = await createFan("push");
    const body = {
      endpoint: endpoint(),
      keys: { p256dh: "c".repeat(87), auth: "d".repeat(22) },
    };
    const first = await apiFetch("/push/subscribe", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify(body),
    });
    expect(first.status).toBe(200);
    const firstPayload = await json<{ subscribed: boolean }>(first);
    expect(firstPayload.subscribed).toBe(true);

    const second = await apiFetch("/push/subscribe", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify(body),
    });
    expect(second.status).toBe(200);
    const secondPayload = await json<{ subscribed: boolean }>(second);
    expect(secondPayload.subscribed).toBe(true);
  });

  it("removes only the owning user's subscription", async () => {
    const owner = await createFan("push-owner");
    const intruder = await createFan("push-intruder");
    const url = endpoint();
    await apiFetch("/push/subscribe", {
      method: "POST",
      token: owner.token,
      body: JSON.stringify({ endpoint: url, keys: { p256dh: "e".repeat(87), auth: "f".repeat(22) } }),
    });

    const foreign = await apiFetch("/push/unsubscribe", {
      method: "POST",
      token: intruder.token,
      body: JSON.stringify({ endpoint: url }),
    });
    expect(foreign.status).toBe(200);
    const foreignPayload = await json<{ removed: number }>(foreign);
    expect(foreignPayload.removed).toBe(0);

    const own = await apiFetch("/push/unsubscribe", {
      method: "POST",
      token: owner.token,
      body: JSON.stringify({ endpoint: url }),
    });
    expect(own.status).toBe(200);
    const ownPayload = await json<{ removed: number }>(own);
    expect(ownPayload.removed).toBe(1);

    const repeat = await apiFetch("/push/unsubscribe", {
      method: "POST",
      token: owner.token,
      body: JSON.stringify({ endpoint: url }),
    });
    const repeatPayload = await json<{ removed: number }>(repeat);
    expect(repeatPayload.removed).toBe(0);
  });

  it("rejects unauthenticated unsubscribes", async () => {
    const response = await apiFetch("/push/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: endpoint() }),
    });
    expect(response.status).toBe(401);
  });
});
