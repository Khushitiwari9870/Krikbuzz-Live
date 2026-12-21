import { Redis } from "ioredis";
import { env } from "../config/env.js";

const globalForRedis = globalThis as unknown as {
  krikbuzzRedis?: Redis;
  krikbuzzSubscriber?: Redis;
  krikbuzzBull?: Redis;
};

function baseOptions() {
  return {
    lazyConnect: false,
    enableOfflineQueue: false,
    retryStrategy: (times: number) => Math.min(times * 200, 5000),
  } as const;
}

export function getRedis(): Redis {
  if (!globalForRedis.krikbuzzRedis) {
    globalForRedis.krikbuzzRedis = new Redis(env.REDIS_URL, {
      ...baseOptions(),
      maxRetriesPerRequest: 1,
      commandTimeout: 5000,
    });
    globalForRedis.krikbuzzRedis.on("error", () => {});
  }
  return globalForRedis.krikbuzzRedis;
}

export function getSubscriber(): Redis {
  if (!globalForRedis.krikbuzzSubscriber) {
    globalForRedis.krikbuzzSubscriber = new Redis(env.REDIS_URL, { ...baseOptions() });
    globalForRedis.krikbuzzSubscriber.on("error", () => {});
  }
  return globalForRedis.krikbuzzSubscriber;
}

export function getBullConnection(): Redis {
  if (!globalForRedis.krikbuzzBull) {
    globalForRedis.krikbuzzBull = new Redis(env.REDIS_URL, {
      ...baseOptions(),
      maxRetriesPerRequest: null,
    });
  }
  return globalForRedis.krikbuzzBull;
}

export function waitReady(connection: Redis, timeoutMs: number): Promise<boolean> {
  if (connection.status === "ready") {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      connection.off("ready", onReady);
      connection.off("end", onEnd);
      resolve(false);
    }, timeoutMs);
    const onReady = () => {
      clearTimeout(timer);
      connection.off("end", onEnd);
      resolve(true);
    };
    const onEnd = () => {
      clearTimeout(timer);
      connection.off("ready", onReady);
      resolve(false);
    };
    connection.once("ready", onReady);
    connection.once("end", onEnd);
  });
}

export async function closeRedis(): Promise<void> {
  const connections = [globalForRedis.krikbuzzRedis, globalForRedis.krikbuzzSubscriber, globalForRedis.krikbuzzBull];
  globalForRedis.krikbuzzRedis = undefined;
  globalForRedis.krikbuzzSubscriber = undefined;
  globalForRedis.krikbuzzBull = undefined;
  await Promise.allSettled(
    connections.map((connection) => (connection ? connection.quit().catch(() => connection.disconnect()) : null)),
  );
}
