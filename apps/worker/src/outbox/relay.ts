import { prisma, markOutboxDone, bumpOutboxAttempts } from "@krikbuzz/database";
import { matchEventsChannel } from "@krikbuzz/shared";
import { getRedis } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { env } from "../config/env.js";

const STALE_AFTER_MS = 4000;
const MAX_ATTEMPTS = 50;
const SWEEP_LIMIT = 200;

let sweeping = false;

export async function sweepOutbox(): Promise<void> {
  if (sweeping) {
    return;
  }
  sweeping = true;
  try {
    const redis = getRedis();
    const events = await prisma.outboxEvent.findMany({
      where: {
        status: "PENDING",
        createdAt: { lt: new Date(Date.now() - STALE_AFTER_MS) },
      },
      orderBy: { createdAt: "asc" },
      take: SWEEP_LIMIT,
    });
    for (const event of events) {
      if (event.attempts >= MAX_ATTEMPTS) {
        await markOutboxDone(prisma, event.id);
        logger.warn({ eventId: event.id, type: event.type }, "outbox event abandoned after max attempts");
        continue;
      }
      try {
        await redis.publish(matchEventsChannel(event.matchId), JSON.stringify(event.payload));
        await markOutboxDone(prisma, event.id);
      } catch {
        await bumpOutboxAttempts(prisma, [event.id]).catch(() => null);
      }
    }
  } catch (error) {
    logger.warn({ err: error }, "outbox sweep failed");
  } finally {
    sweeping = false;
  }
}

export function startOutboxRelay(): NodeJS.Timeout {
  return setInterval(() => {
    void sweepOutbox();
  }, env.OUTBOX_SWEEP_INTERVAL_MS);
}
