import { prisma } from "@krikbuzz/database";
import type { PrismaClient, Innings, Match } from "@krikbuzz/database";
import {
  AWAY_TEAM,
  HOME_TEAM,
  bucketOf,
  bucketPoints,
  matchEventsChannel,
  statusForPoints,
  toBallEvent,
  type BallPayload,
  type WsServerEvent,
} from "@krikbuzz/shared";
import { publishOutboxEvent, recordOutbox } from "@krikbuzz/database";
import { getRedis } from "../plugins/redis.js";
import { logger } from "../plugins/logger.js";
import { getBallNotifier } from "../plugins/pg-notify.js";
import { decideDelivery } from "./probabilities.js";
import { addCommentaryJob, addSummaryJob, addWicketPushJob } from "../queues.js";

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

function rosterFor(teamName: string): string[] {
  if (teamName === HOME_TEAM.name) {
    return HOME_TEAM.players;
  }
  if (teamName === AWAY_TEAM.name) {
    return AWAY_TEAM.players;
  }
  return HOME_TEAM.players;
}

export function inningsIsDone(innings: Innings, oversLimit: number): boolean {
  return (
    innings.wickets >= 10 ||
    innings.legalBalls >= oversLimit * 6 ||
    (innings.target !== null && innings.runs >= innings.target)
  );
}

async function createNextInnings(tx: Tx, match: Match, finished: Innings): Promise<Innings> {
  if (finished.number === 1) {
    const battingTeam = finished.bowlingTeam;
    const bowlingTeam = finished.battingTeam;
    const battingRoster = rosterFor(battingTeam);
    const bowlingRoster = rosterFor(bowlingTeam);
    await tx.match.update({ where: { id: match.id }, data: { currentInnings: 2 } });
    return tx.innings.create({
      data: {
        matchId: match.id,
        cycle: finished.cycle,
        number: 2,
        battingTeam,
        bowlingTeam,
        striker: battingRoster[0] as string,
        nonStriker: battingRoster[1] as string,
        currentBowler: bowlingRoster[0] as string,
        nextBatsmanIndex: 2,
        target: finished.runs + 1,
      },
    });
  }
  const battingRoster = rosterFor(match.homeTeam);
  const bowlingRoster = rosterFor(match.awayTeam);
  const nextCycle = finished.cycle + 1;
  await tx.match.update({
    where: { id: match.id },
    data: { currentCycle: nextCycle, currentInnings: 1 },
  });
  return tx.innings.create({
    data: {
      matchId: match.id,
      cycle: nextCycle,
      number: 1,
      battingTeam: match.homeTeam,
      bowlingTeam: match.awayTeam,
      striker: battingRoster[0] as string,
      nonStriker: battingRoster[1] as string,
      currentBowler: bowlingRoster[0] as string,
      nextBatsmanIndex: 2,
      target: null,
    },
  });
}

export async function generateBall(matchId: string): Promise<BallPayload | null> {
  const outcome = await prisma.$transaction(
    async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) {
        throw new Error(`match ${matchId} not found`);
      }
      const oversLimit = match.oversLimit;
      let innings = await tx.innings.findFirst({
        where: { matchId, status: "LIVE" },
        orderBy: [{ cycle: "desc" }, { number: "desc" }],
      });
      let completedInnings: Innings | null = null;
      if (!innings || inningsIsDone(innings, oversLimit)) {
        const latest = innings
          ? innings
          : await tx.innings.findFirst({
              where: { matchId },
              orderBy: [{ cycle: "desc" }, { number: "desc" }],
            });
        if (!latest) {
          throw new Error("no innings found, run the seed first");
        }
        completedInnings = latest;
        await tx.innings.update({
          where: { id: latest.id },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
        innings = await createNextInnings(tx, match, latest);
      }

      const battingRoster = rosterFor(innings.battingTeam);
      const bowlingRoster = rosterFor(innings.bowlingTeam);
      const overNumber = Math.floor(innings.legalBalls / 6) + 1;
      const bowler = bowlingRoster[(overNumber - 1) % bowlingRoster.length] as string;
      const decision = decideDelivery(overNumber, oversLimit);

      const seqRow = await tx.match.update({
        where: { id: matchId },
        data: { currentSeq: { increment: 1 }, updatedAt: new Date() },
        select: { currentSeq: true },
      });
      const seq = seqRow.currentSeq;

      const lastBall = await tx.ball.findFirst({
        where: { matchId, cycle: innings.cycle, inningsNumber: innings.number },
        orderBy: { seq: "desc" },
        select: { overNumber: true, overRuns: true },
      });
      const overRunsBase = lastBall && lastBall.overNumber === overNumber ? lastBall.overRuns : 0;
      const overRuns = overRunsBase + decision.runsBat + decision.runsExtra;

      const newLegalBalls = innings.legalBalls + (decision.isLegal ? 1 : 0);
      const newRuns = innings.runs + decision.runsBat + decision.runsExtra;
      const newWickets = innings.wickets + (decision.isWicket ? 1 : 0);
      const overComplete = decision.isLegal && newLegalBalls % 6 === 0;
      const inningsComplete = newWickets >= 10 || newLegalBalls >= oversLimit * 6 || (innings.target !== null && newRuns >= innings.target);

      let striker = innings.striker;
      let nonStriker = innings.nonStriker;
      let nextBatsmanIndex = innings.nextBatsmanIndex;
      if (decision.isWicket) {
        if (nextBatsmanIndex < battingRoster.length) {
          striker = battingRoster[nextBatsmanIndex] as string;
          nextBatsmanIndex += 1;
        }
      } else if (
        decision.runsBat % 2 === 1 ||
        ((decision.event === "BYE" || decision.event === "LEG_BYE") && decision.runsExtra % 2 === 1)
      ) {
        [striker, nonStriker] = [nonStriker, striker];
      }
      if (overComplete) {
        [striker, nonStriker] = [nonStriker, striker];
      }

      const ballLabel = `${overNumber}.${(innings.legalBalls % 6) + 1}`;
      const ball = await tx.ball.create({
        data: {
          matchId,
          inningsId: innings.id,
          seq,
          cycle: innings.cycle,
          inningsNumber: innings.number,
          overNumber,
          ballLabel,
          event: decision.event,
          runsBat: decision.runsBat,
          runsExtra: decision.runsExtra,
          extrasType: decision.extrasType,
          isLegal: decision.isLegal,
          isWicket: decision.isWicket,
          wicketType: decision.wicketType,
          batsman: innings.striker,
          nonStriker: innings.nonStriker,
          bowler,
          teamRuns: newRuns,
          teamWickets: newWickets,
          legalBalls: newLegalBalls,
          overRuns,
          overComplete,
          inningsComplete,
        },
      });

      await tx.innings.update({
        where: { id: innings.id },
        data: {
          runs: newRuns,
          wickets: newWickets,
          legalBalls: newLegalBalls,
          extras: { increment: decision.runsExtra },
          striker,
          nonStriker,
          currentBowler: bowler,
          nextBatsmanIndex,
          status: inningsComplete ? "COMPLETED" : "LIVE",
          completedAt: inningsComplete ? new Date() : null,
        },
      });

      const payload = toBallEvent({
        matchId,
        seq,
        cycle: innings.cycle,
        inningsNumber: innings.number,
        overNumber,
        ballLabel,
        event: decision.event,
        runsBat: decision.runsBat,
        runsExtra: decision.runsExtra,
        extrasType: decision.extrasType,
        isLegal: decision.isLegal,
        isWicket: decision.isWicket,
        wicketType: decision.wicketType,
        batsman: innings.striker,
        nonStriker: innings.nonStriker,
        bowler,
        teamRuns: newRuns,
        teamWickets: newWickets,
        legalBalls: newLegalBalls,
        overRuns,
        overComplete,
        inningsComplete,
        battingTeam: innings.battingTeam,
        bowlingTeam: innings.bowlingTeam,
        target: innings.target,
        createdAt: ball.createdAt,
      }) as BallPayload & { type: "ball" };

      const eventId = await recordOutbox(tx, matchId, "BALL", payload);

      if (overComplete || inningsComplete) {
        await settleOverPredictions(tx, matchId, innings.cycle, innings.number, overNumber, overRuns);
      }

      if (inningsComplete) {
        await tx.prediction.updateMany({
          where: {
            matchId,
            cycle: innings.cycle,
            inningsNumber: innings.number,
            status: "PENDING",
          },
          data: { status: "MISSED", points: 0, settledAt: new Date() },
        });
      }

      return { payload, eventId, overComplete, inningsComplete, completedInningsId: completedInnings?.id ?? null, inningsId: innings.id };
    },
    { timeout: 15000 },
  );

  outcome.payload.createdAt = new Date().toISOString();
  const event = JSON.stringify(outcome.payload as WsServerEvent);
  void getBallNotifier()
    .send(event)
    .catch((error: unknown) => {
      logger.warn({ err: error, matchId, seq: outcome.payload.seq }, "postgres notify dispatch failed");
    });
  const published = await publishOutboxEvent(
    prisma,
    getRedis(),
    outcome.eventId,
    matchEventsChannel(matchId),
    event,
  ).catch(() => false);
  if (!published) {
    logger.warn({ matchId, seq: outcome.payload.seq }, "ball publish deferred to outbox relay");
  }

  if (outcome.overComplete) {
    await getRedis().del(`leaderboard:${matchId}`).catch(() => null);
  }
  void addCommentaryJob(matchId, outcome.payload.seq).catch((error) => {
    logger.warn({ err: error, matchId, seq: outcome.payload.seq }, "failed to enqueue commentary job");
  });
  if (outcome.payload.isWicket) {
    void addWicketPushJob(matchId, outcome.payload.seq).catch((error) => {
      logger.warn({ err: error, matchId, seq: outcome.payload.seq }, "failed to enqueue wicket push job");
    });
  }
  if (outcome.inningsComplete) {
    await addSummaryJob(outcome.inningsId).catch((error) => {
      logger.warn({ err: error, inningsId: outcome.inningsId }, "failed to enqueue summary job");
    });
  }
  return outcome.payload;
}

async function settleOverPredictions(
  tx: Tx,
  matchId: string,
  cycle: number,
  inningsNumber: number,
  overNumber: number,
  overRuns: number,
): Promise<void> {
  const predictions = await tx.prediction.findMany({
    where: {
      matchId,
      cycle,
      inningsNumber,
      overNumber,
      status: "PENDING",
    },
  });
  if (predictions.length === 0) {
    return;
  }
  const actual = bucketOf(overRuns);
  const settledAt = new Date();
  for (const prediction of predictions) {
    const points = bucketPoints(prediction.bucket as "0-5" | "6-10" | "11+", actual);
    await tx.prediction.update({
      where: { id: prediction.id },
      data: {
        status: statusForPoints(points),
        points,
        actualRuns: overRuns,
        settledAt,
      },
    });
  }
}
