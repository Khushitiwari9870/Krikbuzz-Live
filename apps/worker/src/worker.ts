import { prisma } from "@krikbuzz/database";
import {
  AWAY_TEAM,
  HOME_TEAM,
  DEFAULT_OVERS_LIMIT,
  DEMO_MATCH_ID,
  simulatorCommandChannel,
  simulatorIntervalKey,
  simulatorPausedKey,
} from "@krikbuzz/shared";
import { env } from "./config/env.js";
import { logger } from "./plugins/logger.js";
import { closeRedis, getRedis, getSubscriber, waitReady } from "./plugins/redis.js";
import { SimulatorLock } from "./simulator/lock.js";
import { generateBall } from "./simulator/engine.js";
import { createCommentaryWorker } from "./processors/commentary.js";
import { createSummaryWorker } from "./processors/summary.js";
import { startOutboxRelay } from "./outbox/relay.js";
import { closeQueues } from "./queues.js";
import type { Worker as BullWorker } from "bullmq";

const matchId = env.DEMO_MATCH_ID;

async function ensureMatchAndInnings(): Promise<void> {
  const match = await prisma.match.upsert({
    where: { id: matchId },
    create: {
      id: matchId,
      title: `${HOME_TEAM.name} vs ${AWAY_TEAM.name}`,
      homeTeam: HOME_TEAM.name,
      awayTeam: AWAY_TEAM.name,
      oversLimit: env.MATCH_OVERS_LIMIT || DEFAULT_OVERS_LIMIT,
      status: "live",
    },
    update: {},
  });
  const live = await prisma.innings.findFirst({ where: { matchId: match.id, status: "LIVE" } });
  if (live) {
    return;
  }
  const any = await prisma.innings.findFirst({ where: { matchId: match.id } });
  if (any) {
    return;
  }
  await prisma.innings.create({
    data: {
      matchId: match.id,
      cycle: 1,
      number: 1,
      battingTeam: HOME_TEAM.name,
      bowlingTeam: AWAY_TEAM.name,
      striker: HOME_TEAM.players[0] as string,
      nonStriker: HOME_TEAM.players[1] as string,
      currentBowler: AWAY_TEAM.players[0] as string,
      nextBatsmanIndex: 2,
    },
  });
}

let running = false;
let tickTimer: NodeJS.Timeout | null = null;
let generating = false;
let relayTimer: NodeJS.Timeout | null = null;
let commentaryWorker: BullWorker | null = null;
let summaryWorker: BullWorker | null = null;
const lock = new SimulatorLock(getRedis(), matchId, env.WORKER_ID, env.LOCK_TTL_SECONDS);

async function currentInterval(): Promise<number> {
  const redis = getRedis();
  const stored = await redis.get(simulatorIntervalKey(matchId)).catch(() => null);
  const parsed = stored ? Number(stored) : NaN;
  if (Number.isInteger(parsed) && parsed >= 1000 && parsed <= 3000) {
    return parsed;
  }
  return env.BALL_INTERVAL_MS;
}

async function tick(): Promise<void> {
  if (!running) {
    return;
  }
  try {
    const owned = await lock.acquireOrRenew();
    if (owned) {
      const paused = await getRedis().get(simulatorPausedKey(matchId)).catch(() => null);
      if (paused !== "1" && !generating) {
        generating = true;
        try {
          await generateBall(matchId);
        } finally {
          generating = false;
        }
      }
    }
  } catch (error) {
    logger.warn({ err: error, matchId }, "simulator tick failed");
  }
  const interval = await currentInterval().catch(() => env.BALL_INTERVAL_MS);
  if (running) {
    tickTimer = setTimeout(() => void tick(), interval);
    tickTimer.unref();
  }
}

async function startCommandListener(): Promise<void> {
  const subscriber = getSubscriber();
  const channel = simulatorCommandChannel(matchId);
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const ready = await waitReady(subscriber, 15000);
    if (!ready) {
      logger.warn({ attempt }, "redis subscriber not ready yet");
      await new Promise((resolve) => setTimeout(resolve, 3000));
      continue;
    }
    try {
      await subscriber.subscribe(channel);
      logger.info({ channel }, "simulator command listener subscribed");
      break;
    } catch (error) {
      logger.warn({ err: error, attempt }, "simulator command subscribe failed");
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  subscriber.on("message", (channel: string, message: string) => {
    if (channel !== simulatorCommandChannel(matchId) || !running) {
      return;
    }
    try {
      const command = JSON.parse(message) as { action?: string };
      if (command.action === "advance" && lock.isHeld && !generating) {
        generating = true;
        void generateBall(matchId)
          .catch((error) => logger.warn({ err: error, matchId }, "advance command failed"))
          .finally(() => {
            generating = false;
          });
      }
    } catch {
      return;
    }
  });
}

async function shutdown(signal: string): Promise<void> {
  if (!running) {
    return;
  }
  running = false;
  logger.info({ signal }, "worker shutdown started");
  const forceExit = setTimeout(() => process.exit(1), 20000);
  forceExit.unref();
  if (tickTimer) {
    clearTimeout(tickTimer);
  }
  if (relayTimer) {
    clearInterval(relayTimer);
  }
  try {
    await lock.release();
    if (commentaryWorker) {
      await commentaryWorker.close();
    }
    if (summaryWorker) {
      await summaryWorker.close();
    }
    await closeQueues();
    await closeRedis();
    await prisma.$disconnect();
    logger.info("worker shutdown complete");
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, "worker shutdown error");
    process.exit(1);
  }
}

async function main(): Promise<void> {
  await ensureMatchAndInnings();
  commentaryWorker = createCommentaryWorker();
  summaryWorker = createSummaryWorker();
  commentaryWorker.on("failed", (job, error) => {
    logger.warn({ jobId: job?.id, err: error }, "commentary job failed");
  });
  summaryWorker.on("failed", (job, error) => {
    logger.warn({ jobId: job?.id, err: error }, "summary job failed");
  });
  relayTimer = startOutboxRelay();
  await startCommandListener();
  running = true;
  await tick();
  logger.info({ matchId, workerId: env.WORKER_ID, intervalMs: env.BALL_INTERVAL_MS }, "simulator worker started");
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "unhandled rejection");
});
process.on("uncaughtException", (error) => {
  logger.error({ err: error }, "uncaught exception");
});

main().catch((error: unknown) => {
  const detail = error instanceof Error ? `${error.message} | ${error.stack ?? ""}` : String(error);
  logger.error(`worker failed to start: ${detail}`);
  process.exit(1);
});
