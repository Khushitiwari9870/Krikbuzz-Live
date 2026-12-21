import { PrismaClient } from "@prisma/client";

export { Prisma, Role, InningsStatus, PredictionStatus, OutboxStatus } from "@prisma/client";
export type * from "@prisma/client";
export * from "./outbox.js";

const globalForPrisma = globalThis as unknown as { krikbuzzPrisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.krikbuzzPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.krikbuzzPrisma = prisma;
}
