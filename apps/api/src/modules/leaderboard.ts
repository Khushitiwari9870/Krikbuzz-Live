import type { FastifyInstance } from "fastify";
import { getLeaderboard } from "../services/leaderboard.js";

export async function leaderboardRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { id: string } }>("/matches/:id/leaderboard", async (request) => {
    const leaderboard = await getLeaderboard(request.params.id);
    return { leaderboard };
  });
}
