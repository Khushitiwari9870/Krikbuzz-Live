import { describe, expect, it } from "vitest";
import { apiFetch, createFan, json, sleep } from "./helpers.js";

async function upcomingOver(token: string): Promise<{ prediction: unknown; upcomingOver: number | null }> {
  const response = await apiFetch("/matches/demo/predictions/upcoming", { token });
  expect(response.status).toBe(200);
  return json(response);
}

async function currentInnings(): Promise<number> {
  const response = await apiFetch("/matches/demo/state");
  const state = await json<{ scoreboard: { innings: number } }>(response);
  return state.scoreboard.innings;
}

describe("predictions", () => {
  it("rejects unauthenticated prediction submissions", async () => {
    const response = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      body: JSON.stringify({ innings: 1, over: 999, bucket: "6-10" }),
    });
    expect(response.status).toBe(401);
  });

  it("rejects invalid buckets", async () => {
    const fan = await createFan("pred");
    const upcoming = await upcomingOver(fan.token);
    const response = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: upcoming.upcomingOver, bucket: "5-9" }),
    });
    expect(response.status).toBe(400);
  });

  it("accepts one prediction for the next over and locks it", async () => {
    const fan = await createFan("lock");
    const upcoming = await upcomingOver(fan.token);
    const target = upcoming.upcomingOver ?? 1;
    const first = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: target, bucket: "6-10" }),
    });
    expect(first.status).toBe(201);
    const created = await json<{ prediction: { overNumber?: number; over?: number; bucket: string; status: string } }>(first);
    expect(created.prediction.bucket).toBe("6-10");
    expect(created.prediction.status).toBe("PENDING");
    const duplicate = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: target, bucket: "11+" }),
    });
    expect(duplicate.status).toBe(409);
  });

  it("rejects predictions for overs that already started", async () => {
    const fan = await createFan("past");
    const response = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: 1, bucket: "0-5" }),
    });
    expect(response.status).toBe(400);
  });

  it("rejects predictions for overs too far ahead", async () => {
    const fan = await createFan("future");
    const upcoming = await upcomingOver(fan.token);
    const target = (upcoming.upcomingOver ?? 1) + 3;
    const response = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: target, bucket: "11+" }),
    });
    expect(response.status).toBe(400);
  });

  it("settles predictions once the over completes and updates the leaderboard", async () => {
    const fan = await createFan("settle");
    const upcoming = await upcomingOver(fan.token);
    const target = upcoming.upcomingOver ?? 1;
    const submit = await apiFetch("/matches/demo/predictions", {
      method: "POST",
      token: fan.token,
      body: JSON.stringify({ innings: await currentInnings(), over: target, bucket: "6-10" }),
    });
    expect([201, 409]).toContain(submit.status);

    const deadline = Date.now() + 120000;
    let settled = false;
    while (Date.now() < deadline) {
      await sleep(5000);
      const mine = await apiFetch("/matches/demo/predictions/mine", { token: fan.token });
      const history = await json<{ predictions: Array<{ over: number; status: string; points: number; actualRuns: number | null }> }>(mine);
      const entry = history.predictions.find((prediction) => prediction.over === target);
      if (entry && entry.status !== "PENDING") {
        expect(entry.points).toBeGreaterThanOrEqual(0);
        expect(entry.actualRuns).not.toBeNull();
        settled = true;
        break;
      }
    }
    expect(settled).toBe(true);

    const board = await apiFetch("/matches/demo/leaderboard");
    const payload = await json<{ leaderboard: Array<{ userId: string; points: number; rank: number; name: string }> }>(board);
    expect(Array.isArray(payload.leaderboard)).toBe(true);
    const mine = payload.leaderboard.find((entry) => entry.userId === fan.userId);
    expect(mine).toBeDefined();
    expect(mine?.points).toBeGreaterThanOrEqual(0);
    if (payload.leaderboard.length > 1) {
      expect(payload.leaderboard[0]?.points).toBeGreaterThanOrEqual(payload.leaderboard[1]?.points ?? 0);
    }
  }, 180000);
});
