import { Redis } from "ioredis";
import { simulatorLockKey } from "@krikbuzz/shared";
import { env } from "../config/env.js";

const RENEW_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("EXPIRE", KEYS[1], ARGV[2])
end
return 0
`;

const RELEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export class SimulatorLock {
  private readonly redis: Redis;
  private readonly matchId: string;
  private readonly ownerId: string;
  private readonly ttlSeconds: number;
  private held = false;

  constructor(redis: Redis, matchId: string, ownerId: string, ttlSeconds: number) {
    this.redis = redis;
    this.matchId = matchId;
    this.ownerId = ownerId;
    this.ttlSeconds = ttlSeconds;
  }

  get isHeld(): boolean {
    return this.held;
  }

  async acquireOrRenew(): Promise<boolean> {
    const key = simulatorLockKey(this.matchId);
    try {
      if (this.held) {
        const renewed = (await this.redis.eval(RENEW_SCRIPT, 1, key, this.ownerId, String(this.ttlSeconds))) as number;
        if (renewed === 1) {
          return true;
        }
        this.held = false;
      }
      const acquired = await this.redis.set(key, this.ownerId, "EX", this.ttlSeconds, "NX");
      if (acquired === "OK") {
        this.held = true;
        return true;
      }
      return false;
    } catch {
      this.held = false;
      return false;
    }
  }

  async release(): Promise<void> {
    if (!this.held) {
      return;
    }
    this.held = false;
    try {
      await this.redis.eval(RELEASE_SCRIPT, 1, simulatorLockKey(this.matchId), this.ownerId);
    } catch {
      return;
    }
  }
}
