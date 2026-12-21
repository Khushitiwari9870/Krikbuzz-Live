import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { listBalls, listChatMessages, listMatches, getMatchState } from "../services/matches.js";
import { parseQuery } from "../middleware/validators.js";

const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
});

const chatQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function matchRoutes(app: FastifyInstance): Promise<void> {
  app.get("/matches", async () => {
    return listMatches();
  });

  app.get<{ Params: { id: string } }>("/matches/:id/balls", async (request) => {
    const query = parseQuery(ballsQuerySchema, request.query);
    return listBalls(request.params.id, query.since);
  });

  app.get<{ Params: { id: string } }>("/matches/:id/state", async (request) => {
    return getMatchState(request.params.id);
  });

  app.get<{ Params: { id: string } }>("/matches/:id/chat", async (request) => {
    const query = parseQuery(chatQuerySchema, request.query);
    return listChatMessages(request.params.id, query.limit);
  });
}
