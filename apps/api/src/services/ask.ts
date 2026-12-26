import { prisma } from "@krikbuzz/database";
import { oversText, runRate } from "@krikbuzz/shared";
import { ASK_SYSTEM, buildAskUser, FALLBACK_PREFIX, AiUnavailableError, sanitizeLine } from "@krikbuzz/ai";
import { orchestrator } from "../ai.js";
import { logger } from "../plugins/logger.js";
import { notFound } from "../middleware/errors.js";
import { getLiveInnings, requireMatch } from "./matches.js";
import type { Innings, Match } from "@krikbuzz/database";

interface InningsFacts {
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  oversText: string;
  runRate: number;
  extras: number;
  target: number | null;
  fours: number;
  sixes: number;
  dots: number;
  completed: boolean;
  runsLastOver: number | null;
  lastOverNumber: number | null;
  topScorer: string | null;
  topScorerRuns: number | null;
  topBowler: string | null;
  topBowlerWickets: number | null;
}

export async function answerQuestion(matchId: string, question: string): Promise<{ answer: string }> {
  const match = await requireMatch(matchId);
  const innings = await getLiveInnings(matchId);
  if (!innings) {
    throw notFound("Match has no innings data");
  }
  const facts = await collectFacts(match, innings);
  const deterministic = answerDeterministically(question, facts);
  if (deterministic) {
    return { answer: deterministic };
  }
  const targeted = await answerOverQuestion(question, match, innings, facts);
  if (targeted) {
    return { answer: targeted };
  }
  return answerWithModel(question, matchId, facts);
}

async function collectFacts(match: Match, innings: Innings): Promise<InningsFacts> {
  const scope = { matchId: match.id, cycle: innings.cycle, inningsNumber: innings.number };
  const [fours, sixes, dots, lastCompletedOver, topScorer, topBowler] = await Promise.all([
    prisma.ball.count({ where: { ...scope, event: "FOUR" } }),
    prisma.ball.count({ where: { ...scope, event: "SIX" } }),
    prisma.ball.count({ where: { ...scope, event: "DOT" } }),
    prisma.ball.findFirst({
      where: { ...scope, overComplete: true },
      orderBy: { seq: "desc" },
      select: { overNumber: true },
    }),
    prisma.ball.groupBy({
      by: ["batsman"],
      where: { ...scope, isLegal: true },
      _sum: { runsBat: true },
      orderBy: { _sum: { runsBat: "desc" } },
      take: 1,
    }),
    prisma.ball.groupBy({
      by: ["bowler"],
      where: { ...scope, isWicket: true },
      _count: { _all: true },
      orderBy: { _count: { bowler: "desc" } },
      take: 1,
    }),
  ]);
  const lastOverAgg = lastCompletedOver
    ? await lastOverRuns(match.id, innings.cycle, innings.number, lastCompletedOver.overNumber)
    : null;
  return {
    inningsNumber: innings.number,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    oversText: oversText(innings.legalBalls),
    runRate: runRate(innings.runs, innings.legalBalls),
    extras: innings.extras,
    target: innings.target,
    fours,
    sixes,
    dots,
    completed: innings.status === "COMPLETED",
    runsLastOver: lastOverAgg?.runs ?? null,
    lastOverNumber: lastOverAgg?.over ?? null,
    topScorer: topScorer[0]?.batsman ?? null,
    topScorerRuns: topScorer[0]?._sum.runsBat ?? null,
    topBowler: topBowler[0]?.bowler ?? null,
    topBowlerWickets: topBowler[0]?._count._all ?? null,
  };
}

async function lastOverRuns(matchId: string, cycle: number, inningsNumber: number, overNumber: number | null) {
  let targetOver = overNumber;
  if (targetOver === null) {
    const lastBall = await prisma.ball.findFirst({
      where: { matchId, cycle, inningsNumber },
      orderBy: { seq: "desc" },
      select: { overNumber: true },
    });
    targetOver = lastBall?.overNumber ?? null;
  }
  if (targetOver === null) {
    return null;
  }
  const agg = await prisma.ball.aggregate({
    where: { matchId, cycle, inningsNumber, overNumber: targetOver },
    _sum: { runsBat: true, runsExtra: true },
  });
  return { over: targetOver, runs: (agg._sum.runsBat ?? 0) + (agg._sum.runsExtra ?? 0) };
}

function answerDeterministically(question: string, facts: InningsFacts): string | null {
  const q = question.toLowerCase();
  const has = (...words: string[]) => words.every((word) => q.includes(word));

  if (has("top scorer") || has("highest scorer") || has("most runs")) {
    if (!facts.topScorer) {
      return FALLBACK_PREFIX;
    }
    return `${facts.topScorer} leads the scoring for ${facts.battingTeam} with ${facts.topScorerRuns} runs in this innings.`;
  }
  if ((has("what") || has("current") || has("team") || has("score")) && (has("score") || has("runs")) && !q.includes("over") && !/\bscored\b/.test(q)) {
    return `${facts.battingTeam} are ${facts.runs}/${facts.wickets} after ${facts.oversText} overs${facts.target ? `, chasing a target of ${facts.target}` : ""}.`;
  }
  if (has("run rate") || has("current run rate") || has("crr")) {
    return `The current run rate is ${facts.runRate}.`;
  }
  if (has("how many", "six")) {
    return `There ${facts.sixes === 1 ? "has been" : "have been"} ${facts.sixes} six${facts.sixes === 1 ? "" : "es"} in this innings.`;
  }
  if (has("how many", "four") || has("how many", "boundary")) {
    return `There ${facts.fours === 1 ? "has been" : "have been"} ${facts.fours} four${facts.fours === 1 ? "" : "s"} off the bat in this innings.`;
  }
  if (has("how many", "wicket")) {
    return `${facts.battingTeam} have lost ${facts.wickets} wicket${facts.wickets === 1 ? "" : "s"}.`;
  }
  if (has("how many", "dot")) {
    return `There have been ${facts.dots} dot balls in this innings.`;
  }
  if (has("how many", "extra")) {
    return `The innings includes ${facts.extras} extras.`;
  }
  if (has("top bowler") || has("best bowler") || has("most wickets")) {
    if (!facts.topBowler) {
      return `${facts.bowlingTeam} are yet to take a wicket in this innings.`;
    }
    return `${facts.topBowler} is the leading wicket-taker with ${facts.topBowlerWickets} dismissal${facts.topBowlerWickets === 1 ? "" : "s"}.`;
  }
  if (has("target")) {
    if (facts.target === null) {
      return "This innings is the first of the match, so there is no target yet.";
    }
    return `${facts.battingTeam} are chasing a target of ${facts.target}.`;
  }
  if (has("batting") || has("who is", "bat")) {
    return `${facts.battingTeam} are batting against ${facts.bowlingTeam}, currently ${facts.runs}/${facts.wickets} in ${facts.oversText} overs.`;
  }
  if (has("who is winning") || has("who will win") || has("result") || has("who won")) {
    if (facts.target !== null) {
      if (facts.completed) {
        return facts.runs >= facts.target ? `${facts.battingTeam} reached the target and won the innings.` : `${facts.battingTeam} finished on ${facts.runs}/${facts.wickets}, short of the target of ${facts.target}.`;
      }
      return `It is too early to say: ${facts.battingTeam} need ${Math.max(facts.target - facts.runs, 0)} more runs to win.`;
    }
    return "The match result cannot be determined yet because the second innings has not started.";
  }
  return null;
}

async function answerOverQuestion(question: string, match: Match, innings: Innings, facts: InningsFacts): Promise<string | null> {
  const q = question.toLowerCase();
  if (!q.includes("over")) {
    return null;
  }
  if (q.includes("last over")) {
    if (facts.runsLastOver === null || facts.lastOverNumber === null) {
      return "No over has been completed yet, so that cannot be determined from the available match data.";
    }
    return `${facts.runsLastOver} runs were scored in over ${facts.lastOverNumber}.`;
  }
  const explicit = q.match(/over\s+(\d+)|over number\s+(\d+)/);
  if (explicit && (q.includes("run") || q.includes("score"))) {
    const overNumber = Number(explicit[1] ?? explicit[2]);
    if (!Number.isInteger(overNumber) || overNumber < 1 || overNumber > match.oversLimit) {
      return `Over ${overNumber} is not a valid over for this ${match.oversLimit}-over innings.`;
    }
    const agg = await prisma.ball.aggregate({
      where: { matchId: match.id, cycle: innings.cycle, inningsNumber: innings.number, overNumber },
      _sum: { runsBat: true, runsExtra: true },
      _count: { _all: true },
    });
    const runs = (agg._sum.runsBat ?? 0) + (agg._sum.runsExtra ?? 0);
    if (agg._count._all === 0) {
      return `Over ${overNumber} has not been played yet, so that cannot be determined from the available match data.`;
    }
    return `${runs} runs were scored in over ${overNumber} of innings ${innings.number}.`;
  }
  return null;
}

async function answerWithModel(question: string, matchId: string, facts: InningsFacts): Promise<{ answer: string }> {
  const recentBalls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: "desc" },
    take: 10,
    select: { ballLabel: true, event: true, runsBat: true, runsExtra: true, batsman: true, bowler: true },
  });
  const factSheet = {
    matchId,
    currentInnings: facts,
    lastTenDeliveries: recentBalls
      .slice()
      .reverse()
      .map((ball) => ({
        ball: ball.ballLabel,
        event: ball.event,
        runsOffBat: ball.runsBat,
        extraRuns: ball.runsExtra,
        batsman: ball.batsman,
        bowler: ball.bowler,
      })),
  };
  try {
    const result = await orchestrator.complete({
      task: "ask",
      system: ASK_SYSTEM,
      user: buildAskUser(question, factSheet),
      maxTokens: 400,
      temperature: 0.1,
    });
    const parsed = parseAskResponse(result.text);
    if (parsed.refused) {
      return { answer: FALLBACK_PREFIX };
    }
    if (parsed.answer) {
      return { answer: parsed.answer };
    }
    return { answer: FALLBACK_PREFIX };
  } catch (error) {
    if (error instanceof AiUnavailableError) {
      logger.warn({ attempts: error.attempts }, "ask providers unavailable");
      return {
        answer: `The assistant could not reach an AI provider right now. From the verified match data: ${facts.battingTeam} are ${facts.runs}/${facts.wickets} in ${facts.oversText} overs.`,
      };
    }
    throw error;
  }
}

function parseAskResponse(raw: string): { answer: string | null; refused: boolean } {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) {
    return { answer: null, refused: true };
  }
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { answer?: unknown; refused?: unknown };
    if (parsed.refused === true) {
      return { answer: null, refused: true };
    }
    if (typeof parsed.answer === "string" && parsed.answer.trim().length > 0) {
      return { answer: sanitizeLine(parsed.answer), refused: false };
    }
  } catch {
    return { answer: null, refused: true };
  }
  return { answer: null, refused: true };
}
