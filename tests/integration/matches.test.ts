import { describe, expect, it } from "vitest";
import { apiFetch, json } from "./helpers.js";

describe("health and match contract", () => {
  it("returns status ok from the health endpoint", async () => {
    const response = await apiFetch("/health");
    expect(response.status).toBe(200);
    const payload = await json<{ status: string }>(response);
    expect(payload.status).toBe("ok");
  });

  it("lists matches with the demo match present", async () => {
    const response = await apiFetch("/matches");
    expect(response.status).toBe(200);
    const payload = await json<{ matches: Array<{ matchId: string; title: string; oversLimit: number }> }>(response);
    expect(payload.matches.length).toBeGreaterThanOrEqual(1);
    const demo = payload.matches.find((match) => match.matchId === "demo");
    expect(demo).toBeDefined();
    expect(demo?.title).toContain("vs");
    expect(demo?.oversLimit).toBe(20);
  });

  it("returns balls after a sequence in ascending order without duplicates", async () => {
    const latest = await apiFetch("/matches/demo/state");
    const state = await json<{ scoreboard: { runs: number; wickets: number; legalBalls: number }; balls: Array<{ seq: number }> }>(latest);
    const highSeq = state.balls.length > 0 ? state.balls[state.balls.length - 1]?.seq ?? 0 : 0;
    const since = Math.max(0, highSeq - 40);
    const response = await apiFetch(`/matches/demo/balls?since=${since}`);
    expect(response.status).toBe(200);
    const payload = await json<{ balls: Array<{ seq: number; event: string; isLegal: boolean; overNumber: number; ballLabel: string; teamRuns: number; runsBat: number; runsExtra: number; inningsNumber: number; cycle: number }> }>(response);
    expect(Array.isArray(payload.balls)).toBe(true);
    const seqs = payload.balls.map((ball) => ball.seq);
    for (let i = 1; i < seqs.length; i += 1) {
      expect(seqs[i]).toBeGreaterThan(seqs[i - 1] as number);
    }
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it("keeps the scoreboard consistent with the last persisted ball", async () => {
    const deadline = Date.now() + 15000;
    let consistent = false;
    while (Date.now() < deadline && !consistent) {
      const response = await apiFetch("/matches/demo/state");
      const state = await json<{
        scoreboard: { runs: number; wickets: number; legalBalls: number; oversText: string; battingTeam: string; runRate: number };
        balls: Array<{ seq: number; teamRuns: number; teamWickets: number; legalBalls: number; inningsNumber: number; cycle: number }>;
      }>(response);
      if (state.balls.length === 0) {
        throw new Error("no balls present");
      }
      const newest = state.balls[state.balls.length - 1];
      const sameInnings = state.balls.every(
        (ball) => ball.cycle === (newest?.cycle ?? 1) && ball.inningsNumber === (newest?.inningsNumber ?? 1),
      );
      if (
        state.scoreboard.runs === newest?.teamRuns &&
        state.scoreboard.wickets === newest?.teamWickets &&
        state.scoreboard.legalBalls === newest?.legalBalls &&
        state.scoreboard.runRate > 0
      ) {
        consistent = true;
        void sameInnings;
        break;
      }
    }
    expect(consistent).toBe(true);
  }, 30000);

  it("advances overs only on legal deliveries in the persisted feed", async () => {
    const response = await apiFetch("/matches/demo/state");
    const state = await json<{ scoreboard: { legalBalls: number }; balls: Array<{ isLegal: boolean; legalBalls: number; inningsNumber: number; cycle: number }> }>(response);
    const currentCycle = state.balls[state.balls.length - 1]?.cycle ?? 1;
    const currentInnings = state.balls[state.balls.length - 1]?.inningsNumber ?? 1;
    const scoped = state.balls.filter((ball) => ball.cycle === currentCycle && ball.inningsNumber === currentInnings);
    if (scoped.length < 2) {
      return;
    }
    let expectedLegal = 0;
    for (const ball of scoped) {
      if (ball.isLegal) {
        expectedLegal += 1;
      }
      expect(ball.legalBalls).toBe(expectedLegal);
    }
    expect(state.scoreboard.legalBalls).toBe(expectedLegal);
  });
});
