import { Worker, type Job } from "bullmq";
import { prisma } from "@krikbuzz/database";
import { Prisma } from "@krikbuzz/database";
import {
  BATCH_COMMENTARY_SYSTEM,
  buildBatchCommentaryUser,
  extractBatchLines,
  sanitizeLine,
  type CommentFacts,
} from "@krikbuzz/ai";
import { COMMENTARY_QUEUE, matchEventsChannel, oversText } from "@krikbuzz/shared";
import { getBullConnection } from "../plugins/redis.js";
import { getRedis } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { env } from "../config/env.js";
import { orchestrator } from "../ai.js";
import { getCommentaryQueue, type CommentaryJobData } from "../queues.js";

function toFacts(ball: {
  seq: number;
  ballLabel: string;
  event: string;
  runsBat: number;
  runsExtra: number;
  wicketType: string | null;
  teamRuns: number;
  teamWickets: number;
  legalBalls: number;
  batsman: string;
  bowler: string;
  innings: { battingTeam: string; bowlingTeam: string };
}): CommentFacts {
  return {
    seq: ball.seq,
    ballLabel: ball.ballLabel,
    event: ball.event,
    runsBat: ball.runsBat,
    runsExtra: ball.runsExtra,
    batsman: ball.batsman,
    bowler: ball.bowler,
    wicketType: ball.wicketType,
    teamRuns: ball.teamRuns,
    teamWickets: ball.teamWickets,
    legalBalls: ball.legalBalls,
    battingTeam: ball.innings.battingTeam,
    bowlingTeam: ball.innings.bowlingTeam,
  };
}

export function templateLine(facts: CommentFacts): string {
  const score = `${facts.teamRuns}/${facts.teamWickets} after ${oversText(facts.legalBalls)} overs`;
  switch (facts.event) {
    case "SIX":
      return `${facts.batsman} launches ${facts.bowler} over the ropes for six — ${score}.`;
    case "FOUR":
      return `${facts.batsman} finds the boundary off ${facts.bowler} — ${score}.`;
    case "TRIPLE":
      return `${facts.batsman} pushes ${facts.bowler} into the deep and scrambles three — ${score}.`;
    case "DOUBLE":
      return `${facts.batsman} works ${facts.bowler} away and turns hard for two — ${score}.`;
    case "SINGLE":
      return `${facts.batsman} tucks ${facts.bowler} into a gap for a single — ${score}.`;
    case "WICKET":
      return `${facts.batsman} is ${facts.wicketType ?? "dismissed"} by ${facts.bowler} — ${score}.`;
    case "WIDE":
      return `${facts.bowler} strays wide outside the mark and the umpire stretches his arms — ${score}.`;
    case "NO_BALL":
      return `${facts.bowler} oversteps and concedes a no-ball — ${score}.`;
    case "BYE":
      return `The ball beats the bat and the batters steal a bye — ${score}.`;
    case "LEG_BYE":
      return `Off the pad, and away they scramble for a leg-bye — ${score}.`;
    default:
      return `${facts.bowler} nails the length and ${facts.batsman} can only defend — dot ball, ${score}.`;
  }
}

async function saveComment(matchId: string, ballId: string, seq: number, text: string, provider: string): Promise<boolean> {
  try {
    await prisma.comment.create({ data: { matchId, ballId, seq, text, provider } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return false;
    }
    throw error;
  }
}

async function publishCommentary(matchId: string, seq: number, text: string, provider: string): Promise<void> {
  const redis = getRedis();
  await redis
    .publish(matchEventsChannel(matchId), JSON.stringify({ type: "commentary", matchId, seq, text, provider }))
    .catch(() => null);
}

const AI_COMMENTARY_EVENTS = new Set(["FOUR", "SIX", "WICKET"]);

async function aiBudgetAvailable(matchId: string): Promise<boolean> {
  const redis = getRedis();
  const key = `commentary:budget:${new Date().toISOString().slice(0, 10)}`;
  try {
    const used = await redis.incr(key);
    if (used === 1) {
      await redis.expire(key, 172800);
    }
    if (used > env.COMMENTARY_AI_DAILY_BUDGET) {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

async function processCommentaryJob(job: Job<CommentaryJobData>): Promise<void> {
  const { matchId, seq } = job.data;
  const existing = await prisma.comment.findUnique({ where: { matchId_seq: { matchId, seq } } });
  if (existing) {
    return;
  }
  const current = await prisma.ball.findUnique({
    where: { matchId_seq: { matchId, seq } },
    include: { innings: true },
  });
  if (!current) {
    return;
  }
  const highlightBall = AI_COMMENTARY_EVENTS.has(current.event);
  const budgetAvailable = highlightBall ? await aiBudgetAvailable(matchId) : false;
  const extraSeqs: number[] = [];
  if (budgetAvailable) {
    try {
      const waiting = await getCommentaryQueue().getJobs(["waiting"], 0, env.COMMENTARY_BATCH_SIZE - 1);
      for (const waitingJob of waiting) {
        const data = waitingJob.data as CommentaryJobData;
        if (data.matchId === matchId && data.seq !== seq && data.seq > seq) {
          const ball = await prisma.ball.findUnique({
            where: { matchId_seq: { matchId, seq: data.seq } },
            select: { event: true },
          });
          if (ball && AI_COMMENTARY_EVENTS.has(ball.event)) {
            extraSeqs.push(data.seq);
          }
        }
      }
    } catch {
      extraSeqs.length = 0;
    }
  }
  const extras = extraSeqs.length
    ? await prisma.ball.findMany({
        where: { matchId, seq: { in: extraSeqs } },
        include: { innings: true },
      })
    : [];
  const allFacts = [toFacts(current), ...extras.map((ball) => toFacts(ball))];

  let provider = "engine";
  const lines = new Map<number, string>();
  if (budgetAvailable) {
    try {
      const result = await orchestrator.complete({
        task: "commentary",
        system: BATCH_COMMENTARY_SYSTEM,
        user: buildBatchCommentaryUser(allFacts),
        maxTokens: 90 * allFacts.length + 40,
        temperature: 0.6,
      });
      const parsed = extractBatchLines(result.text);
      if (parsed) {
        for (const line of parsed) {
          lines.set(line.seq, sanitizeLine(line.text));
        }
        provider = result.provider;
      }
    } catch (error) {
      logger.warn({ err: error, matchId, seq }, "commentary providers unavailable, using factual fallback");
    }
  }

  const published: Array<{ ballId: string; seq: number; text: string; provider: string }> = [];
  for (const facts of allFacts) {
    const ballRow = facts.seq === seq ? current : extras.find((ball) => ball.seq === facts.seq);
    if (!ballRow) {
      continue;
    }
    let text = lines.get(facts.seq) ?? "";
    let usedProvider = "engine";
    if (text.length === 0) {
      text = templateLine(facts);
    } else {
      usedProvider = provider;
    }
    const saved = await saveComment(ballRow.matchId, ballRow.id, ballRow.seq, text, usedProvider);
    if (saved) {
      published.push({ ballId: ballRow.id, seq: ballRow.seq, text, provider: usedProvider });
    }
  }
  for (const item of published) {
    await publishCommentary(matchId, item.seq, item.text, item.provider);
  }
}

export function createCommentaryWorker(): Worker<CommentaryJobData> {
  return new Worker<CommentaryJobData>(COMMENTARY_QUEUE, processCommentaryJob, {
    connection: getBullConnection(),
    concurrency: 2,
    limiter: { max: env.COMMENTARY_RATE_PER_MINUTE, duration: 60000 },
  });
}
