import { prisma } from "@krikbuzz/database";
import { oversText, runRate, toBallEvent, type BallPayload, type BatterScorePayload, type ScoreboardPayload, type BallRow } from "@krikbuzz/shared";
import type { Ball, Comment, Innings, Match } from "@krikbuzz/database";
import { notFound } from "../middleware/errors.js";

const BALLS_PAGE_LIMIT = 5000;

export async function listMatches() {
  const matches = await prisma.match.findMany({ orderBy: { createdAt: "desc" } });
  return {
    matches: matches.map((match) => ({
      matchId: match.id,
      title: match.title,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      status: match.status,
      cycle: match.currentCycle,
      innings: match.currentInnings,
      oversLimit: match.oversLimit,
      currentSeq: match.currentSeq,
      updatedAt: match.updatedAt.toISOString(),
    })),
  };
}

export async function requireMatch(matchId: string): Promise<Match> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    throw notFound("Match not found");
  }
  return match;
}

export async function getLiveInnings(matchId: string): Promise<Innings | null> {
  const live = await prisma.innings.findFirst({
    where: { matchId, status: "LIVE" },
    orderBy: [{ cycle: "desc" }, { number: "desc" }],
  });
  if (live) {
    return live;
  }
  return prisma.innings.findFirst({
    where: { matchId },
    orderBy: [{ cycle: "desc" }, { number: "desc" }],
  });
}

export async function getMatchState(matchId: string) {
  const matchWithLive = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      innings: {
        where: { status: "LIVE" },
        orderBy: [{ cycle: "desc" }, { number: "desc" }],
        take: 1,
      },
    },
  });
  if (!matchWithLive) {
    throw notFound("Match not found");
  }
  const liveInnings = matchWithLive.innings[0] ?? null;
  const innings = liveInnings ?? (await getLiveInnings(matchId));
  if (!innings) {
    throw notFound("Match has no innings data");
  }
  const match: Match = matchWithLive;
  const [firstInnings, recentBalls, summary, batterRuns, batterBalls] = await Promise.all([
    match.currentInnings > 1
      ? prisma.innings.findFirst({
          where: { matchId, cycle: innings.cycle, number: 1 },
        })
      : Promise.resolve(null),
    prisma.ball.findMany({
      where: { matchId, cycle: innings.cycle, inningsNumber: innings.number },
      orderBy: { seq: "desc" },
      take: 12,
      include: { commentary: true },
    }),
    prisma.inningsSummary.findFirst({
      where: { matchId, cycle: innings.cycle, inningsNumber: innings.number },
      orderBy: { createdAt: "desc" },
    }),
    prisma.ball.groupBy({
      by: ["batsman"],
      where: { matchId, cycle: innings.cycle, inningsNumber: innings.number },
      _sum: { runsBat: true },
    }),
    prisma.ball.groupBy({
      by: ["batsman"],
      where: { matchId, cycle: innings.cycle, inningsNumber: innings.number, isLegal: true },
      _count: { batsman: true },
    }),
  ]);
  const runsByBatter = new Map(batterRuns.map((row) => [row.batsman, row._sum.runsBat ?? 0]));
  const ballsByBatter = new Map(batterBalls.map((row) => [row.batsman, row._count.batsman]));
  const batterScore = (name: string): BatterScorePayload => ({
    name,
    runs: runsByBatter.get(name) ?? 0,
    balls: ballsByBatter.get(name) ?? 0,
  });
  const batters = [batterScore(innings.striker), batterScore(innings.nonStriker)];
  const scoreboard = buildScoreboard(match, innings, firstInnings?.runs ?? null, batters);
  const balls = recentBalls
    .slice()
    .reverse()
    .map((ball) => toBallEvent(toRow(ball, innings), ball.commentary?.text ?? null));
  return {
    scoreboard,
    balls: balls as BallPayload[],
    summary: summary ? (JSON.parse(summary.highlights) as string[]) : null,
  };
}

export function buildScoreboard(
  match: Match,
  innings: Innings,
  firstInningsRuns: number | null,
  batters: BatterScorePayload[] = [],
): ScoreboardPayload {
  return {
    matchId: match.id,
    cycle: match.currentCycle,
    innings: match.currentInnings,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    oversText: oversText(innings.legalBalls),
    oversLimit: match.oversLimit,
    runRate: runRate(innings.runs, innings.legalBalls),
    extras: innings.extras,
    target: innings.target,
    status: innings.status === "COMPLETED" ? "between-innings" : "live",
    striker: innings.striker,
    nonStriker: innings.nonStriker,
    bowler: innings.currentBowler,
    firstInningsRuns: innings.number > 1 ? firstInningsRuns : null,
    batters,
    updatedAt: new Date().toISOString(),
  };
}

export async function listBalls(matchId: string, since: number) {
  await requireMatch(matchId);
  const balls = await prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: "asc" },
    take: BALLS_PAGE_LIMIT + 1,
    include: { commentary: true, innings: true },
  });
  const hasMore = balls.length > BALLS_PAGE_LIMIT;
  const page = hasMore ? balls.slice(0, BALLS_PAGE_LIMIT) : balls;
  return {
    balls: page.map((ball) => toBallEvent(toJoinedRow(ball), ball.commentary?.text ?? null)),
    hasMore,
  };
}

export function toJoinedRow(ball: Ball & { commentary?: Comment | null; innings: Innings }): BallRow {
  return {
    matchId: ball.matchId,
    seq: ball.seq,
    cycle: ball.cycle,
    inningsNumber: ball.inningsNumber,
    overNumber: ball.overNumber,
    ballLabel: ball.ballLabel,
    event: ball.event,
    runsBat: ball.runsBat,
    runsExtra: ball.runsExtra,
    extrasType: ball.extrasType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    batsman: ball.batsman,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    teamRuns: ball.teamRuns,
    teamWickets: ball.teamWickets,
    legalBalls: ball.legalBalls,
    overRuns: ball.overRuns,
    overComplete: ball.overComplete,
    inningsComplete: ball.inningsComplete,
    battingTeam: ball.innings.battingTeam,
    bowlingTeam: ball.innings.bowlingTeam,
    target: ball.innings.target,
    createdAt: ball.createdAt,
  };
}

export function toRow(ball: Ball, innings: Innings): BallRow {
  return {
    matchId: ball.matchId,
    seq: ball.seq,
    cycle: ball.cycle,
    inningsNumber: ball.inningsNumber,
    overNumber: ball.overNumber,
    ballLabel: ball.ballLabel,
    event: ball.event,
    runsBat: ball.runsBat,
    runsExtra: ball.runsExtra,
    extrasType: ball.extrasType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    batsman: ball.batsman,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    teamRuns: ball.teamRuns,
    teamWickets: ball.teamWickets,
    legalBalls: ball.legalBalls,
    overRuns: ball.overRuns,
    overComplete: ball.overComplete,
    inningsComplete: ball.inningsComplete,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    target: innings.target,
    createdAt: ball.createdAt,
  };
}

export async function listChatMessages(matchId: string, limit: number) {
  await requireMatch(matchId);
  const messages = await prisma.chatMessage.findMany({
    where: { matchId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
    include: { user: { select: { id: true, name: true } } },
  });
  return {
    messages: messages
      .slice()
      .reverse()
      .map((message) => ({
        id: message.id,
        matchId: message.matchId,
        text: message.text,
        user: { id: message.user.id, name: message.user.name },
        createdAt: message.createdAt.toISOString(),
      })),
  };
}
