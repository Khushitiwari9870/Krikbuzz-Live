import type { FastifyInstance } from "fastify";
import { simulateSchema } from "@krikbuzz/shared";
import {
  simulatorCommandChannel,
  simulatorIntervalKey,
  simulatorPausedKey,
} from "@krikbuzz/shared";
import { getRedis } from "../plugins/redis.js";
import { parseBody, requireAdmin } from "../middleware/validators.js";
import { serviceUnavailable } from "../middleware/errors.js";
import { requireMatch } from "../services/matches.js";

export async function simulateRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>("/matches/:id/simulate", async (request, reply) => {
    requireAdmin(request);
    const input = parseBody(simulateSchema, request.body ?? {});
    await requireMatch(request.params.id);
    const redis = getRedis();
    try {
      if (input.action === "pause") {
        await redis.set(simulatorPausedKey(request.params.id), "1");
      } else if (input.action === "resume") {
        await redis.del(simulatorPausedKey(request.params.id));
      } else {
        await redis.publish(
          simulatorCommandChannel(request.params.id),
          JSON.stringify({ action: "advance" }),
        );
      }
      if (input.intervalMs !== undefined) {
        await redis.set(simulatorIntervalKey(request.params.id), String(input.intervalMs));
      }
    } catch {
      throw serviceUnavailable("The simulator control plane is temporarily unreachable");
    }
    return reply.code(202).send({ accepted: true, action: input.action });
  });
}
