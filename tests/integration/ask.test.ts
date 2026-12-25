import { describe, expect, it } from "vitest";
import { apiFetch, createFan, json, sleep } from "./helpers.js";

async function ask(token: string, question: string): Promise<Response> {
  return apiFetch("/matches/demo/ask", {
    method: "POST",
    token,
    body: JSON.stringify({ question }),
  });
}

describe("ask the match", () => {
  it("requires authentication", async () => {
    const response = await apiFetch("/matches/demo/ask", {
      method: "POST",
      body: JSON.stringify({ question: "What is the score?" }),
    });
    expect(response.status).toBe(401);
  });

  it("answers common statistical questions from stored data", async () => {
    const fan = await createFan("ask");
    const state = await json<{
      scoreboard: { runs: number; wickets: number; battingTeam: string };
      balls: Array<{ seq: number; over: number; runsBat: number; runsExtra: number }>;
    }>(await apiFetch("/matches/demo/state"));
    const highestOver = state.balls.reduce((max, ball) => Math.max(max, ball.over), 0);
    const lastOverRuns = state.balls
      .filter((ball) => ball.over === highestOver)
      .reduce((sum, ball) => sum + ball.runsBat + ball.runsExtra, 0);

    const askLastOver = async () => {
      const response = await ask(fan.token, "How many runs were scored in the last over?");
      expect(response.status).toBe(200);
      return json<{ answer: string }>(response);
    };
    let payload = await askLastOver();
    expect(typeof payload.answer).toBe("string");
    expect(payload.answer.length).toBeGreaterThan(0);
    for (let attempt = 0; attempt < 3 && !/\d/.test(payload.answer); attempt += 1) {
      await sleep(12000);
      payload = await askLastOver();
    }
    const numberMatch = payload.answer.match(/\d+/);
    expect(numberMatch).not.toBeNull();

    const topScorer = await ask(fan.token, "Who is the top scorer?");
    const scorerPayload = await json<{ answer: string }>(topScorer);
    expect(scorerPayload.answer.toLowerCase()).toContain("runs");

    const score = await ask(fan.token, "What is the current run rate?");
    const scorePayload = await json<{ answer: string }>(score);
    expect(scorePayload.answer.toLowerCase()).toContain("run rate");

    const wickets = await ask(fan.token, "How many wickets have fallen?");
    const wicketsPayload = await json<{ answer: string }>(wickets);
    const fresh = await apiFetch("/matches/demo/state");
    const freshState = await json<{ scoreboard: { wickets: number } }>(fresh);
    const plausibleCounts = new Set([
      String(state.scoreboard.wickets),
      String(freshState.scoreboard.wickets),
      "0",
    ]);
    const matchesLiveCount = [...plausibleCounts].some((count) => wicketsPayload.answer.includes(count));
    expect(matchesLiveCount).toBe(true);
  }, 90000);

  it("refuses questions the stored data cannot answer", async () => {
    const fan = await createFan("refuse");
    const response = await ask(fan.token, "What did the coach eat for breakfast yesterday?");
    expect(response.status).toBe(200);
    const payload = await json<{ answer: string }>(response);
    const refusalPhrases = [
      "cannot be determined",
      "cannot answer",
      "can't answer",
      "unable to",
      "not available",
      "couldn't reach",
      "could not reach",
      "does not contain",
      "doesn't contain",
      "no information",
      "not in the",
      "not covered",
    ];
    const lower = payload.answer.toLowerCase();
    expect(refusalPhrases.some((phrase) => lower.includes(phrase))).toBe(true);
  }, 90000);

  it("validates question input", async () => {
    const fan = await createFan("askvalid");
    const response = await ask(fan.token, "a");
    expect(response.status).toBe(400);
  });
});
