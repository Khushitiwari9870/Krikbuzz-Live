import type { Prisma, PrismaClient } from "@prisma/client";

export interface EventPublisher {
  publish(channel: string, message: string): Promise<number>;
}

export async function recordOutbox(
  client: PrismaClient | Prisma.TransactionClient,
  matchId: string,
  type: string,
  payload: unknown,
): Promise<string> {
  const event = await client.outboxEvent.create({
    data: { matchId, type, payload: payload as Prisma.InputJsonValue },
  });
  return event.id;
}

export async function markOutboxDone(client: PrismaClient, eventId: string): Promise<void> {
  await client.outboxEvent.update({
    where: { id: eventId },
    data: { status: "DONE", processedAt: new Date(), attempts: { increment: 1 } },
  });
}

export async function publishOutboxEvent(
  client: PrismaClient,
  publisher: EventPublisher,
  eventId: string,
  channel: string,
  message: string,
): Promise<boolean> {
  try {
    await publisher.publish(channel, message);
  } catch {
    return false;
  }
  try {
    await markOutboxDone(client, eventId);
  } catch {
    return true;
  }
  return true;
}

export async function bumpOutboxAttempts(client: PrismaClient, eventIds: string[]): Promise<void> {
  await Promise.allSettled(
    eventIds.map((id) =>
      client.outboxEvent.update({ where: { id }, data: { attempts: { increment: 1 } } }).catch(() => null),
    ),
  );
}
