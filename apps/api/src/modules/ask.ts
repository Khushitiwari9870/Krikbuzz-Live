import type { FastifyInstance } from "fastify";
import { askSchema } from "@krikbuzz/shared";
import { parseBody, requireUser } from "../middleware/validators.js";
import { answerQuestion } from "../services/ask.js";
import { env } from "../config/env.js";

export async function askRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>(
    "/matches/:id/ask",
    {
      config: {
        rateLimit: {
          max: env.ASK_RATE_LIMIT_MAX,
          timeWindow: "1 minute",
        },
      },
    },
    async (request) => {
      requireUser(request);
      const input = parseBody(askSchema, request.body);
      return answerQuestion(request.params.id, input.question);
    },
  );
}
