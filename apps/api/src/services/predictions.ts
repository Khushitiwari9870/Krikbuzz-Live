import { prisma } from "@krikbuzz/database";
import { Prisma } from "@krikbuzz/database";
import type { PredictionInput, PredictionPayload } from "@krikbuzz/shared";
import { badRequest, conflict, notFound } from "../middleware/errors.js";
import { getLiveInnings, requireMatch } from "./matches.js";

export async function createPrediction(userId: string, matchId: string, input: PredictionInput) {
  const match = await requireMatch(matchId);
  const innings = await getLiveInnings(matchId);
  if (!innings) {
    throw notFound("Match has no live innings");
  }
  if (innings.status !== "LIVE") {
    throw badRequest("Predictions are only accepted while an innings is in progress");
  }
  if (innings.number !== input.innings || innings.cycle !== match.currentCycle) {
    throw badRequest(
      `Predictions currently target innings ${innings.number} of the ongoing cycle, but innings ${input.innings} was requested`,
    );
  }
  const existing = await prisma.prediction.findFirst({
    where: {
      userId,
      matchId,
      cycle: innings.cycle,
      inningsNumber: innings.number,
      overNumber: input.over,
    },
  });
  if (existing) {
    throw conflict("You have already predicted this over");
  }
  const latestBall = await prisma.ball.findFirst({
    where: { matchId, cycle: innings.cycle, inningsNumber: innings.number },
    orderBy: { seq: "desc" },
    select: { overNumber: true },
  });
  const upcomingOver = latestBall ? latestBall.overNumber + 1 : 1;
  if (input.over < upcomingOver) {
    throw badRequest(`Over ${input.over} has already started or finished, so predictions for it are locked`);
  }
  if (input.over > upcomingOver) {
    throw badRequest(`Only the next over (over ${upcomingOver}) accepts predictions right now`);
  }
  if (input.over > match.oversLimit) {
    throw badRequest(`This innings only has ${match.oversLimit} overs`);
  }
  try {
    const prediction = await prisma.prediction.create({
      data: {
        userId,
        matchId,
        cycle: innings.cycle,
        inningsId: innings.id,
        inningsNumber: innings.number,
        overNumber: input.over,
        bucket: input.bucket,
      },
    });
    return { prediction: toPayload(prediction) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw conflict("You have already predicted this over");
    }
    throw error;
  }
}

export async function listMyPredictions(userId: string, matchId: string): Promise<PredictionPayload[]> {
  await requireMatch(matchId);
  const predictions = await prisma.prediction.findMany({
    where: { userId, matchId },
    orderBy: [{ cycle: "desc" }, { inningsNumber: "asc" }, { overNumber: "asc" }],
  });
  return predictions.map(toPayload);
}

export async function findPredictionForOver(userId: string, matchId: string, cycle: number, innings: number, over: number) {
  const prediction = await prisma.prediction.findFirst({
    where: { userId, matchId, cycle, inningsNumber: innings, overNumber: over },
  });
  return prediction ? toPayload(prediction) : null;
}

function toPayload(prediction: {
  id: string;
  matchId: string;
  userId: string;
  cycle: number;
  inningsNumber: number;
  overNumber: number;
  bucket: string;
  status: string;
  points: number;
  actualRuns: number | null;
  settledAt: Date | null;
  createdAt: Date;
}): PredictionPayload {
  return {
    id: prediction.id,
    matchId: prediction.matchId,
    userId: prediction.userId,
    cycle: prediction.cycle,
    innings: prediction.inningsNumber,
    over: prediction.overNumber,
    bucket: prediction.bucket as PredictionPayload["bucket"],
    status: prediction.status as PredictionPayload["status"],
    points: prediction.points,
    actualRuns: prediction.actualRuns,
    settledAt: prediction.settledAt ? prediction.settledAt.toISOString() : null,
    createdAt: prediction.createdAt.toISOString(),
  };
}
