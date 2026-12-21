import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { predictionSchema } from "@krikbuzz/shared";
import { prisma } from "@krikbuzz/database";
import { parseBody, requireUser } from "../middleware/validators.js";
import { createPrediction, findPredictionForOver, listMyPredictions } from "../services/predictions.js";
import { getLiveInnings, requireMatch } from "../services/matches.js";

const upcomingQuerySchema = z.object({
  over: z.coerce.number().int().min(1).max(200).optional(),
});

export async function predictionRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>("/matches/:id/predictions", async (request, reply) => {
    const user = requireUser(request);
    const input = parseBody(predictionSchema, request.body);
    const result = await createPrediction(user.id, request.params.id, input);
    return reply.code(201).send(result);
  });

  app.get<{ Params: { id: string } }>("/matches/:id/predictions/mine", async (request) => {
    const user = requireUser(request);
    const predictions = await listMyPredictions(user.id, request.params.id);
    return { predictions };
  });

  app.get<{ Params: { id: string } }>("/matches/:id/predictions/upcoming", async (request) => {
    const user = requireUser(request);
    const match = await requireMatch(request.params.id);
    const innings = await getLiveInnings(request.params.id);
    if (!innings) {
      return { prediction: null, upcomingOver: null };
    }
    const latestBall = await prisma.ball.findFirst({
      where: { matchId: match.id, cycle: innings.cycle, inningsNumber: innings.number },
      orderBy: { seq: "desc" },
      select: { overNumber: true },
    });
    const upcomingOver = latestBall ? latestBall.overNumber + 1 : 1;
    const prediction = await findPredictionForOver(
      user.id,
      match.id,
      innings.cycle,
      innings.number,
      upcomingOver,
    );
    return { prediction, upcomingOver };
  });
}
