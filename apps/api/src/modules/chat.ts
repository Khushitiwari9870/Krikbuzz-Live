import type { FastifyInstance } from "fastify";
import { chatSchema } from "@krikbuzz/shared";
import { parseBody, requireUser } from "../middleware/validators.js";
import { sendMessage } from "../services/chat.js";

export async function chatRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>(
    "/matches/:id/chat",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const input = parseBody(chatSchema, request.body);
      const result = await sendMessage(user.id, user.name, request.params.id, input);
      return reply.code(201).send(result);
    },
  );
}
