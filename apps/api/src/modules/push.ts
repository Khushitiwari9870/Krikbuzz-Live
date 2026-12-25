import type { FastifyInstance } from "fastify";
import { pushSubscribeSchema, pushUnsubscribeSchema } from "@krikbuzz/shared";
import { prisma } from "@krikbuzz/database";
import { parseBody, requireUser } from "../middleware/validators.js";
import { env } from "../config/env.js";

export async function pushRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/push/config",
    {
      config: {
        rateLimit: {
          max: 120,
          timeWindow: "1 minute",
        },
      },
    },
    async () => ({ publicKey: env.VAPID_PUBLIC_KEY }),
  );

  app.post(
    "/push/subscribe",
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
      const input = parseBody(pushSubscribeSchema, request.body);
      await prisma.pushSubscription.upsert({
        where: { endpoint: input.endpoint },
        create: {
          userId: user.id,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
        },
        update: {
          userId: user.id,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
        },
      });
      return reply.code(200).send({ subscribed: true, endpoint: input.endpoint });
    },
  );

  app.post(
    "/push/unsubscribe",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
    },
    async (request) => {
      const user = requireUser(request);
      const input = parseBody(pushUnsubscribeSchema, request.body);
      const removed = await prisma.pushSubscription.deleteMany({
        where: { endpoint: input.endpoint, userId: user.id },
      });
      return { subscribed: removed.count === 0, removed: removed.count };
    },
  );
}
