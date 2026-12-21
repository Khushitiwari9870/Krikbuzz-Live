import { Worker, type Job } from "bullmq";
import { prisma } from "@krikbuzz/database";
import { SUMMARY_QUEUE, matchEventsChannel, oversText, type InningsSummaryPayload } from "@krikbuzz/shared";
import { SUMMARY_SYSTEM, buildSummaryUser, sanitizeLine } from "@krikbuzz/ai";
import { getBullConnection } from "../plugins/redis.js";
import { getRedis } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { orchestrator } from "../ai.js";
import type { SummaryJobData } from "../queues.js";

export function templateHighlights(facts: SummaryFactSet): string[] {
  const lines = [
    `${facts.topScorer ?? "The top order"} led the way with ${facts.topScorerRuns ?? 0} runs for ${facts.battingTeam}.`,
    facts.topBowler
      ? `${facts.topBowler} was the pick of the bowlers with ${facts.topBowlerWickets} wickets.`
      : `${facts.bowlingTeam} could not find a breakthrough until late in the innings.`,
    `The highest-scoring over was over ${facts.bestOverNumber}, which produced ${facts.bestOverRuns} runs.`,
  ];
  if (facts.sixes + facts.fours === 0) {
    lines[2] = `${facts.battingTeam} could not find a single boundary in the innings.`;
  }
  return lines;
}

interface SummaryFactSet {
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  oversText: string;
  fours: number;
  sixes: number;
  topScorer: string | null;
  topScorerRuns: number | null;
  topBowler: string | null;
  topBowlerWickets: number | null;
  bestOverNumber: number | null;
  bestOverRuns: number | null;
}

async function processSummaryJob(job: Job<SummaryJobData>): Promise<void> {
  const { inningsId } = job.data;
  const innings = await prisma.innings.findUnique({ where: { id: inningsId } });
  if (!innings) {
    return;
  }
  const scope = { matchId: innings.matchId, cycle: innings.cycle, inningsNumber: innings.number };
  const [topScorer, topBowler, bestOver, fours, sixes] = await Promise.all([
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
    prisma.ball.groupBy({
      by: ["overNumber"],
      where: { ...scope, isLegal: true },
      _sum: { runsBat: true, runsExtra: true },
      orderBy: { _sum: { runsBat: "desc" } },
      take: 1,
    }),
    prisma.ball.count({ where: { ...scope, event: "FOUR" } }),
    prisma.ball.count({ where: { ...scope, event: "SIX" } }),
  ]);
  const facts: SummaryFactSet = {
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    oversText: oversText(innings.legalBalls),
    fours,
    sixes,
    topScorer: topScorer[0]?.batsman ?? null,
    topScorerRuns: topScorer[0]?._sum.runsBat ?? null,
    topBowler: topBowler[0]?.bowler ?? null,
    topBowlerWickets: topBowler[0]?._count._all ?? null,
    bestOverNumber: bestOver[0]?.overNumber ?? null,
    bestOverRuns:
      bestOver[0]?._sum.runsBat !== null || bestOver[0]?._sum.runsExtra !== null
        ? (bestOver[0]?._sum.runsBat ?? 0) + (bestOver[0]?._sum.runsExtra ?? 0)
        : null,
  };
  let highlights = templateHighlights(facts);
  let provider = "engine";
  try {
    const result = await orchestrator.complete({
      task: "summary",
      system: SUMMARY_SYSTEM,
      user: buildSummaryUser(facts),
      maxTokens: 240,
      temperature: 0.4,
    });
    const parsed = result.text
      .split("\n")
      .map((line) => sanitizeLine(line))
      .filter((line) => line.length > 0)
      .slice(0, 3);
    if (parsed.length === 3) {
      highlights = parsed;
      provider = result.provider;
    }
  } catch (error) {
    logger.warn({ err: error, inningsId }, "summary providers unavailable, using factual fallback");
  }
  await prisma.inningsSummary.upsert({
    where: { inningsId },
    create: {
      inningsId,
      matchId: innings.matchId,
      cycle: innings.cycle,
      inningsNumber: innings.number,
      highlights: JSON.stringify(highlights),
      provider,
    },
    update: {
      highlights: JSON.stringify(highlights),
      provider,
    },
  });
  const summary: InningsSummaryPayload = {
    matchId: innings.matchId,
    cycle: innings.cycle,
    innings: innings.number,
    battingTeam: innings.battingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    oversText: oversText(innings.legalBalls),
    highlights,
  };
  await getRedis()
    .publish(matchEventsChannel(innings.matchId), JSON.stringify({ type: "summary", matchId: innings.matchId, summary }))
    .catch(() => null);
}

export function createSummaryWorker(): Worker<SummaryJobData> {
  return new Worker<SummaryJobData>(SUMMARY_QUEUE, processSummaryJob, {
    connection: getBullConnection(),
    concurrency: 1,
  });
}
