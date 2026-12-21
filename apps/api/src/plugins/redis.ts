import { Redis } from "ioredis";
import { env } from "../config/env.js";

const globalForRedis = globalThis as unknown as { krikbuzzRedis?: Redis; krikbuzzSubscriber?: Redis };

function createConnection(): Redis {
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: false,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: (times) => Math.min(times * 200, 5000),
    commandTimeout: 5000,
  });
  redis.on("error", () => {});
  return redis;
}

export function getRedis(): Redis {
  if (!globalForRedis.krikbuzzRedis) {
    globalForRedis.krikbuzzRedis = createConnection();
  }
  return globalForRedis.krikbuzzRedis;
}

export function getSubscriber(): Redis {
  if (!globalForRedis.krikbuzzSubscriber) {
    globalForRedis.krikbuzzSubscriber = createConnection();
  }
  return globalForRedis.krikbuzzSubscriber;
}

export async function closeRedis(): Promise<void> {
  const connections = [globalForRedis.krikbuzzRedis, globalForRedis.krikbuzzSubscriber];
  globalForRedis.krikbuzzRedis = undefined;
  globalForRedis.krikbuzzSubscriber = undefined;
  await Promise.allSettled(
    connections.map((connection) => (connection ? connection.quit().catch(() => connection.disconnect()) : null)),
  );
}
