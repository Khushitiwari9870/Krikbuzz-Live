import { Prisma } from "@krikbuzz/database";
import { prisma, recordOutbox, publishOutboxEvent } from "@krikbuzz/database";
import {
  CHAT_RATE_LIMIT_MAX,
  CHAT_RATE_LIMIT_WINDOW_SECONDS,
  matchEventsChannel,
  type ChatMessagePayload,
  type ChatInput,
  type WsServerEvent,
} from "@krikbuzz/shared";
import { MODERATION_SYSTEM, buildModerationUser, parseModerationVerdict, AiUnavailableError } from "@krikbuzz/ai";
import { getRedis } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { AppError, payloadUnprocessable, serviceUnavailable } from "../middleware/errors.js";
import { orchestrator } from "../ai.js";
import { requireMatch } from "./matches.js";

const LOCAL_BLOCKLIST: RegExp[] = [
  /\b(f+u+c+k+\s*w+i+f+f+|m+o+t+h+e+r+f+u+c+k+e+r+s*|b+a+s+t+a+r+d+s*)\b/i,
  /\b(k+u+t+t+a|c+h+u+t+i+y+a|m+a+d+a+r+c+h+o+d+|b+e+h+e+n+c+h+o+d+)\b/i,
  /\b(n[i1]gg+[ea]r?s?|f[a4]gg+o?t?s?)\b/i,
];

function failsLocalBlocklist(text: string): boolean {
  return LOCAL_BLOCKLIST.some((pattern) => pattern.test(text));
}

export async function sendMessage(userId: string, userName: string, matchId: string, input: ChatInput) {
  await requireMatch(matchId);
  await enforceRateLimit(userId, matchId);
  await moderate(input.text);
  const message = await createMessage(userId, matchId, input.text);
  const payload: ChatMessagePayload = {
    id: message.id,
    matchId,
    text: message.text,
    user: { id: userId, name: userName },
    createdAt: message.createdAt.toISOString(),
  };
  const event: WsServerEvent = { type: "chat", matchId, message: payload };
  const channel = matchEventsChannel(matchId);
  const eventId = await recordOutbox(prisma, matchId, "CHAT", event);
  const published = await publishOutboxEvent(prisma, getRedis(), eventId, channel, JSON.stringify(event));
  if (!published) {
    logger.warn({ matchId }, "chat publish deferred to outbox relay");
  }
  return { message: payload };
}

const RATE_WINDOW_MS = CHAT_RATE_LIMIT_WINDOW_SECONDS * 1000;

async function enforceRateLimit(userId: string, matchId: string) {
  const redis = getRedis();
  const key = `chat:rate:${matchId}:${userId}`;
  const now = Date.now();
  try {
    let count = 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const pipeline = redis.multi();
        pipeline.zremrangebyscore(key, 0, now - RATE_WINDOW_MS);
        pipeline.zadd(key, now, `${now}:${Math.random().toString(36).slice(2, 8)}`);
        pipeline.zcard(key);
        pipeline.expire(key, CHAT_RATE_LIMIT_WINDOW_SECONDS + 2);
        const results = await pipeline.exec();
        count = Array.isArray(results) ? Number(results[2]?.[1] ?? 0) : 0;
        break;
      } catch (error) {
        if (attempt === 1) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
    if (count > CHAT_RATE_LIMIT_MAX) {
      throw new AppError(
        429,
        "RATE_LIMITED",
        `Rate limit exceeded: maximum ${CHAT_RATE_LIMIT_MAX} messages per ${CHAT_RATE_LIMIT_WINDOW_SECONDS} seconds`,
      );
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw serviceUnavailable("Chat is temporarily unavailable because the rate limiter cannot be reached");
  }
}

async function moderate(text: string) {
  if (failsLocalBlocklist(text)) {
    throw payloadUnprocessable("Message rejected by moderation");
  }
  try {
    const result = await orchestrator.complete({
      task: "moderation",
      system: MODERATION_SYSTEM,
      user: buildModerationUser(text),
      maxTokens: 260,
      temperature: 0,
      timeoutMs: 12000,
      validate: (response) => parseModerationVerdict(response) !== "UNKNOWN",
    });
    const verdict = parseModerationVerdict(result.text);
    if (verdict === "ABUSE") {
      throw payloadUnprocessable("Message rejected by moderation");
    }
  } catch (error) {
    if (error instanceof AiUnavailableError) {
      logger.warn(
        { attempts: error.attempts, text: text.slice(0, 40) },
        "moderation providers unavailable, falling back to deterministic blocklist",
      );
      return;
    }
    throw error;
  }
}

async function createMessage(userId: string, matchId: string, text: string) {
  try {
    return await prisma.chatMessage.create({ data: { userId, matchId, text } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new Error("Match not found");
    }
    throw error;
  }
}
