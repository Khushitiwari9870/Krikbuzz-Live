import { Queue } from "bullmq";
import { COMMENTARY_QUEUE, SUMMARY_QUEUE, WICKET_PUSH_QUEUE } from "@krikbuzz/shared";
import { getBullConnection } from "./plugins/redis.js";
import { env } from "./config/env.js";

export interface CommentaryJobData {
  matchId: string;
  seq: number;
}

export interface SummaryJobData {
  inningsId: string;
}

export interface WicketPushJobData {
  matchId: string;
  seq: number;
}

const globalForQueues = globalThis as unknown as {
  krikbuzzCommentaryQueue?: Queue;
  krikbuzzSummaryQueue?: Queue;
  krikbuzzWicketPushQueue?: Queue;
};

export function getCommentaryQueue(): Queue {
  if (!globalForQueues.krikbuzzCommentaryQueue) {
    globalForQueues.krikbuzzCommentaryQueue = new Queue(COMMENTARY_QUEUE, {
      connection: getBullConnection(),
    });
  }
  return globalForQueues.krikbuzzCommentaryQueue;
}

export function getSummaryQueue(): Queue {
  if (!globalForQueues.krikbuzzSummaryQueue) {
    globalForQueues.krikbuzzSummaryQueue = new Queue(SUMMARY_QUEUE, {
      connection: getBullConnection(),
    });
  }
  return globalForQueues.krikbuzzSummaryQueue;
}

export function getWicketPushQueue(): Queue {
  if (!globalForQueues.krikbuzzWicketPushQueue) {
    globalForQueues.krikbuzzWicketPushQueue = new Queue(WICKET_PUSH_QUEUE, {
      connection: getBullConnection(),
    });
  }
  return globalForQueues.krikbuzzWicketPushQueue;
}

export async function addCommentaryJob(matchId: string, seq: number): Promise<void> {
  const queue = getCommentaryQueue();
  await queue.add("commentary", { matchId, seq } satisfies CommentaryJobData, {
    jobId: `${matchId}-${seq}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 4000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  });
}

export async function addSummaryJob(inningsId: string): Promise<void> {
  const queue = getSummaryQueue();
  await queue.add("summary", { inningsId } satisfies SummaryJobData, {
    jobId: `summary-${inningsId}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 14 * 86400 },
  });
}

export async function addWicketPushJob(matchId: string, seq: number): Promise<void> {
  const queue = getWicketPushQueue();
  await queue.add("wicket-push", { matchId, seq } satisfies WicketPushJobData, {
    jobId: `wicket-push-${matchId}-${seq}`,
    attempts: 2,
    backoff: { type: "exponential", delay: 3000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  });
}

export async function closeQueues(): Promise<void> {
  const queues = [
    globalForQueues.krikbuzzCommentaryQueue,
    globalForQueues.krikbuzzSummaryQueue,
    globalForQueues.krikbuzzWicketPushQueue,
  ];
  globalForQueues.krikbuzzCommentaryQueue = undefined;
  globalForQueues.krikbuzzSummaryQueue = undefined;
  globalForQueues.krikbuzzWicketPushQueue = undefined;
  await Promise.allSettled(queues.map((queue) => (queue ? queue.close() : null)));
  void env;
}
