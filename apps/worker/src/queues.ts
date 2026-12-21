import { Queue } from "bullmq";
import { COMMENTARY_QUEUE, SUMMARY_QUEUE } from "@krikbuzz/shared";
import { getBullConnection } from "./plugins/redis.js";
import { env } from "./config/env.js";

export interface CommentaryJobData {
  matchId: string;
  seq: number;
}

export interface SummaryJobData {
  inningsId: string;
}

const globalForQueues = globalThis as unknown as {
  krikbuzzCommentaryQueue?: Queue;
  krikbuzzSummaryQueue?: Queue;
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

export async function addCommentaryJob(matchId: string, seq: number): Promise<void> {
  const queue = getCommentaryQueue();
  await queue.add("commentary", { matchId, seq } satisfies CommentaryJobData, {
    jobId: `${matchId}:${seq}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 4000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  });
}

export async function addSummaryJob(inningsId: string): Promise<void> {
  const queue = getSummaryQueue();
  await queue.add("summary", { inningsId } satisfies SummaryJobData, {
    jobId: `summary:${inningsId}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 14 * 86400 },
  });
}

export async function closeQueues(): Promise<void> {
  const queues = [globalForQueues.krikbuzzCommentaryQueue, globalForQueues.krikbuzzSummaryQueue];
  globalForQueues.krikbuzzCommentaryQueue = undefined;
  globalForQueues.krikbuzzSummaryQueue = undefined;
  await Promise.allSettled(queues.map((queue) => (queue ? queue.close() : null)));
  void env;
}
