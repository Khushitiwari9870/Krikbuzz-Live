import { prisma } from "@krikbuzz/database";
import type { LeaderboardEntryPayload } from "@krikbuzz/shared";
import { getRedis } from "../plugins/redis.js";
import { requireMatch } from "./matches.js";

const CACHE_TTL_SECONDS = 5;

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntryPayload[]> {
  await requireMatch(matchId);
  const redis = getRedis();
  const cacheKey = `leaderboard:${matchId}`;
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached) {
    try {
      return JSON.parse(cached) as LeaderboardEntryPayload[];
    } catch {
      return computeLeaderboard(matchId);
    }
  }
  const entries = await computeLeaderboard(matchId);
  await redis
    .set(cacheKey, JSON.stringify(entries), "EX", CACHE_TTL_SECONDS)
    .catch(() => null);
  return entries;
}

export async function invalidateLeaderboardCache(matchId: string): Promise<void> {
  const redis = getRedis();
  await redis.del(`leaderboard:${matchId}`).catch(() => null);
}

async function computeLeaderboard(matchId: string): Promise<LeaderboardEntryPayload[]> {
  const grouped = await prisma.prediction.groupBy({
    by: ["userId"],
    where: { matchId, status: { not: "PENDING" } },
    _sum: { points: true },
    _count: { _all: true },
  });
  if (grouped.length === 0) {
    return [];
  }
  const exactCounts = await prisma.prediction.groupBy({
    by: ["userId"],
    where: { matchId, status: "EXACT" },
    _count: { _all: true },
  });
  const adjacentCounts = await prisma.prediction.groupBy({
    by: ["userId"],
    where: { matchId, status: "ADJACENT" },
    _count: { _all: true },
  });
  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((row) => row.userId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(users.map((user) => [user.id, user.name]));
  const exactById = new Map(exactCounts.map((row) => [row.userId, row._count._all]));
  const adjacentById = new Map(adjacentCounts.map((row) => [row.userId, row._count._all]));
  const rows = grouped.map((row) => ({
    userId: row.userId,
    name: nameById.get(row.userId) ?? "Fan",
    points: row._sum.points ?? 0,
    exactCount: exactById.get(row.userId) ?? 0,
    adjacentCount: adjacentById.get(row.userId) ?? 0,
    settledCount: row._count._all,
  }));
  rows.sort((a, b) => b.points - a.points || b.exactCount - a.exactCount || a.name.localeCompare(b.name));
  return rows.map((row, index) => ({
    rank: index + 1,
    userId: row.userId,
    name: row.name,
    points: row.points,
    exactCount: row.exactCount,
    adjacentCount: row.adjacentCount,
    settledCount: row.settledCount,
  }));
}
