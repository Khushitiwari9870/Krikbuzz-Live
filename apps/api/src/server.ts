import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { prisma } from "@krikbuzz/database";
import { env, corsOrigins } from "./config/env.js";
import { logger } from "./plugins/logger.js";
import { closeRedis } from "./plugins/redis.js";
import { AppError } from "./middleware/errors.js";
import { registerAuthDecorators } from "./middleware/auth.js";
import { healthRoutes } from "./modules/health.js";
import { authRoutes } from "./modules/auth.js";
import { matchRoutes } from "./modules/matches.js";
import { predictionRoutes } from "./modules/predictions.js";
import { leaderboardRoutes } from "./modules/leaderboard.js";
import { chatRoutes } from "./modules/chat.js";
import { askRoutes } from "./modules/ask.js";
import { simulateRoutes } from "./modules/simulate.js";
import { pushRoutes } from "./modules/push.js";
import { hub } from "./websocket/hub.js";
import { getRedis } from "./plugins/redis.js";

async function buildServer() {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      ...(env.NODE_ENV === "development" ? { transport: { target: "pino-pretty" } } : {}),
    },
    bodyLimit: 32 * 1024,
    trustProxy: true,
  });

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: false });
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin not allowed by CORS"), false);
    },
    methods: ["GET", "POST", "OPTIONS"],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: "1 minute",
    hook: "onRequest",
  });
  await registerAuthDecorators(app);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      reply.code(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.code,
        message: error.message,
      });
      return;
    }
    const forwarded = error as { statusCode?: number; name?: string; message?: string };
    if (typeof forwarded.statusCode === "number" && forwarded.statusCode < 500) {
      reply.code(forwarded.statusCode).send({
        statusCode: forwarded.statusCode,
        error: forwarded.name ?? "ERROR",
        message: forwarded.message ?? "Request failed",
      });
      return;
    }
    request.log.error({ err: error });
    reply.code(500).send({
      statusCode: 500,
      error: "INTERNAL",
      message: "Something went wrong on our side",
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ statusCode: 404, error: "NOT_FOUND", message: "Route not found" });
  });

  await app.register(healthRoutes, { prefix: "/api" });
  await app.register(authRoutes, { prefix: "/api" });
  await app.register(matchRoutes, { prefix: "/api" });
  await app.register(predictionRoutes, { prefix: "/api" });
  await app.register(leaderboardRoutes, { prefix: "/api" });
  await app.register(chatRoutes, { prefix: "/api" });
  await app.register(askRoutes, { prefix: "/api" });
  await app.register(simulateRoutes, { prefix: "/api" });
  await app.register(pushRoutes, { prefix: "/api" });

  return app;
}

async function main() {
  const app = await buildServer();
  await app.listen({ port: env.PORT, host: env.HOST });
  hub.attach(app.server);
  getRedis().ping().catch(() => null);
  logger.info({ port: env.PORT, providers: orchestratorProviderNames() }, "krikbuzz api listening");

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, "graceful shutdown started");
    const forceExit = setTimeout(() => process.exit(1), 15000);
    forceExit.unref();
    try {
      await hub.shutdown();
      await app.close();
      await closeRedis();
      await prisma.$disconnect();
      logger.info("graceful shutdown complete");
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, "error during shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "unhandled rejection");
  });
  process.on("uncaughtException", (error) => {
    logger.error({ err: error }, "uncaught exception");
  });
}

function orchestratorProviderNames(): string[] {
  return ["openrouter", "gemini"];
}

main().catch((error: unknown) => {
  const detail = error instanceof Error ? `${error.message} | ${error.stack ?? ""}` : String(error);
  logger.error(`api failed to start: ${detail}`);
  process.exit(1);
});
