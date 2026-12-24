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

const STATE_SCRIPT = `
local current = redis.call("GET", KEYS[1])
local owned = 0
if current == ARGV[1] then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
  owned = 1
elseif current == false then
  if redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[2], "NX") ~= false then
    owned = 1
  end
end
if owned == 0 then
  return {0}
end
local paused = redis.call("GET", KEYS[2])
local interval = redis.call("GET", KEYS[3])
return {1, paused, interval}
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

  async acquireOrRenewWithState(
    pausedKey: string,
    intervalKey: string
  ): Promise<{ owned: boolean; paused: boolean; interval: number | null }> {
    const lockKey = simulatorLockKey(this.matchId);
    try {
      const result = (await this.redis.eval(
        STATE_SCRIPT,
        3,
        lockKey,
        pausedKey,
        intervalKey,
        this.ownerId,
        String(this.ttlSeconds)
      )) as [number] | [number, string | null, string | null];
      if (result[0] !== 1) {
        this.held = false;
        return { owned: false, paused: false, interval: null };
      }
      this.held = true;
      const intervalRaw = result[2] === null || result[2] === undefined ? null : Number(result[2]);
      return {
        owned: true,
        paused: result[1] === "1",
        interval: Number.isInteger(intervalRaw) ? intervalRaw : null
      };
    } catch {
      this.held = false;
      return { owned: false, paused: false, interval: null };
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
