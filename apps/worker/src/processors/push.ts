import { Worker, type Job } from "bullmq";
import webpush from "web-push";
import { prisma } from "@krikbuzz/database";
import { WICKET_PUSH_QUEUE, wicketPushPayload } from "@krikbuzz/shared";
import { getBullConnection } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { env } from "../config/env.js";
import type { WicketPushJobData } from "../queues.js";

let vapidConfigured = false;

function ensureVapid(): boolean {
  if (vapidConfigured) {
    return true;
  }
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return false;
  }
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  vapidConfigured = true;
  return true;
}

function goneStatus(error: unknown): number | null {
  const status = (error as { statusCode?: unknown }).statusCode;
  if (typeof status !== "number") {
    return null;
  }
  if (status === 404 || status === 410) {
    return status;
  }
  return null;
}

async function processWicketPushJob(job: Job<WicketPushJobData>): Promise<void> {
  const { matchId, seq } = job.data;
  if (!ensureVapid()) {
    logger.warn({ matchId, seq }, "wicket push skipped because vapid keys are not configured");
    return;
  }
  const ball = await prisma.ball.findUnique({
    where: { matchId_seq: { matchId, seq } },
    include: { innings: true },
  });
  if (!ball || !ball.isWicket) {
    return;
  }
  const total = await prisma.pushSubscription.count();
  if (total === 0) {
    return;
  }
  const payload = wicketPushPayload({
    batsman: ball.batsman,
    wicketType: ball.wicketType,
    bowler: ball.bowler,
    battingTeam: ball.innings.battingTeam,
    teamRuns: ball.teamRuns,
    teamWickets: ball.teamWickets,
    legalBalls: ball.legalBalls,
    target: ball.innings.target,
  });
  const payloadStr = JSON.stringify(payload);
  const subscriptions = await prisma.pushSubscription.findMany({
    take: env.PUSH_MAX_RECIPIENTS,
    orderBy: { id: "asc" },
  });
  let sent = 0;
  const dead: string[] = [];
  for (let index = 0; index < subscriptions.length; index += env.PUSH_BATCH_SIZE) {
    const batch = subscriptions.slice(index, index + env.PUSH_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((row) =>
        webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          payloadStr,
          { TTL: 60 },
        ),
      ),
    );
    results.forEach((result, position) => {
      if (result.status === "fulfilled") {
        sent += 1;
        return;
      }
      if (goneStatus(result.reason) !== null) {
        dead.push(batch[position]!.id);
      }
    });
  }
  if (dead.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: dead } } }).catch(() => null);
  }
  logger.info({ matchId, seq, sent, pruned: dead.length, total }, "wicket push dispatched");
}

export function createWicketPushWorker(): Worker<WicketPushJobData> {
  return new Worker<WicketPushJobData>(WICKET_PUSH_QUEUE, processWicketPushJob, {
    connection: getBullConnection(),
    concurrency: 1,
  });
}
