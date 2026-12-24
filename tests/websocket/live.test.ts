import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { sleep } from "../integration/helpers.js";
import { API_BASE, WS_BASE } from "../integration/helpers.js";

interface BallEvent {
  type: string;
  seq: number;
}

function openSocket(since: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${WS_BASE}?matchId=demo&since=${since}`);
    socket.on("open", () => resolve(socket));
    socket.on("error", reject);
  });
}

function collectBalls(socket: WebSocket): BallEvent[] {
  const balls: BallEvent[] = [];
  socket.on("message", (data) => {
    try {
      const event = JSON.parse(data.toString()) as BallEvent;
      if (event.type === "ball") {
        balls.push(event);
      }
    } catch {
      return;
    }
  });
  return balls;
}

const sockets: WebSocket[] = [];

afterAll(async () => {
  for (const socket of sockets) {
    try {
      socket.close();
    } catch {
      continue;
    }
  }
  await sleep(200);
});

describe("websocket live stream", () => {
  it("connects, welcomes and replays historical balls in order", async () => {
    const socket = await openSocket(0);
    sockets.push(socket);
    const received: Array<Record<string, unknown>> = [];
    const done = new Promise<void>((resolve) => {
      socket.on("message", (data) => {
        const event = JSON.parse(data.toString()) as Record<string, unknown>;
        received.push(event);
        if (event.type === "synced") {
          resolve();
        }
      });
    });
    await done;
    socket.close();
    expect(received[0]?.type).toBe("welcome");
    const balls = received.filter((event) => event.type === "ball") as Array<{ seq: number }>;
    expect(balls.length).toBeGreaterThan(0);
    const seqs = balls.map((ball) => ball.seq);
    for (let i = 1; i < seqs.length; i += 1) {
      const previous = seqs[i - 1];
      const current = seqs[i];
      if (previous === undefined || current === undefined) {
        throw new Error(`missing sequence at index ${i}`);
      }
      expect(current).toBe(previous + 1);
    }
    expect(new Set(seqs).size).toBe(seqs.length);
    const synced = received.find((event) => event.type === "synced") as { lastSeq: number } | undefined;
    expect(synced?.lastSeq).toBeGreaterThan(0);
  }, 30000);

  it("replays from a given sequence then streams live balls", async () => {
    const snapshot = await openSocket(0);
    let lastSeq = 0;
    await new Promise<void>((resolve) => {
      snapshot.on("message", (data) => {
        const event = JSON.parse(data.toString()) as { type: string; seq?: number };
        if (event.type === "synced") {
          resolve();
        }
      });
    });
    snapshot.close();
    const state = await fetch(`${process.env.KRIKBUZZ_API_BASE ?? "https://api-production-9ecb7637.up.railway.app/api"}/matches/demo/state`).then((r) => r.json() as Promise<{ balls: Array<{ seq: number }> }>);
    lastSeq = state.balls[state.balls.length - 1]?.seq ?? 0;

    const socket = await openSocket(lastSeq - 5);
    sockets.push(socket);
    const balls = collectBalls(socket);
    await sleep(9000);
    socket.close();
    expect(balls.length).toBeGreaterThanOrEqual(5);
    expect(balls[0]?.seq).toBe(lastSeq - 4);
    const liveArrivals = balls.filter((ball) => ball.seq > lastSeq);
    expect(liveArrivals.length).toBeGreaterThanOrEqual(1);
  }, 30000);

  it("recovers every missed ball after reconnecting without gaps", async () => {
    const socket = await openSocket(0);
    let lastSeq = 0;
    await new Promise<void>((resolve) => {
      socket.on("message", (data) => {
        const event = JSON.parse(data.toString()) as { type: string; seq?: number; lastSeq?: number };
        if (event.type === "synced" && event.lastSeq) {
          lastSeq = Number(event.lastSeq);
          resolve();
        }
        if (event.type === "ball" && typeof event.seq === "number") {
          lastSeq = event.seq;
        }
      });
    });
    await sleep(12000);
    socket.close();
    const missedDuringPause = 3;
    await sleep(2800 * missedDuringPause + 2000);

    const reconnected = await openSocket(lastSeq);
    sockets.push(reconnected);
    const missedBalls: number[] = [];
    const synced = new Promise<void>((resolve) => {
      reconnected.on("message", (data) => {
        const event = JSON.parse(data.toString()) as { type: string; seq?: number };
        if (event.type === "ball" && typeof event.seq === "number") {
          missedBalls.push(event.seq);
        }
        if (event.type === "synced") {
          resolve();
        }
      });
    });
    await synced;
    await sleep(3000);
    reconnected.close();

    expect(missedBalls.length).toBeGreaterThan(0);
    for (let i = 1; i < missedBalls.length; i += 1) {
      const previous = missedBalls[i - 1];
      const current = missedBalls[i];
      if (previous === undefined || current === undefined) {
        throw new Error(`missing sequence at index ${i}`);
      }
      expect(current).toBe(previous + 1);
    }
    expect(missedBalls[0]).toBe(lastSeq + 1);
  }, 60000);

  it("delivers live balls to fifty simultaneous clients in order", async () => {
    const clientCount = 50;
    const state = await fetch(`${API_BASE}/matches/demo/state`).then((r) =>
      r.json() as Promise<{ balls: Array<{ seq: number }> }>,
    );
    const headSeq = state.balls.length > 0 ? (state.balls[state.balls.length - 1]?.seq ?? 0) : 0;
    const clients: Array<{ socket: WebSocket; balls: Array<{ seq: number; receivedAt: number }> }> = [];
    for (let index = 0; index < clientCount; index += 1) {
      const socket = await openSocket(headSeq);
      const entry = { socket, balls: [] as Array<{ seq: number; receivedAt: number }> };
      socket.on("message", (data) => {
        const event = JSON.parse(data.toString()) as { type: string; seq?: number };
        if (event.type === "ball" && typeof event.seq === "number") {
          entry.balls.push({ seq: event.seq, receivedAt: Date.now() });
        }
      });
      clients.push(entry);
      sockets.push(socket);
    }
    const before = await Promise.all(
      clients.map(async (client) => {
        let high = 0;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 4000);
          client.socket.on("message", (data) => {
            const event = JSON.parse(data.toString()) as { type: string; lastSeq?: number; seq?: number };
            if (event.type === "synced" && event.lastSeq) {
              high = event.lastSeq;
              clearTimeout(timer);
              resolve();
            }
          });
        });
        return high;
      }),
    );
    const baseline = Math.max(...before, headSeq);

    const ballPromises = clients.map(
      (client) =>
        new Promise<number>((resolve) => {
          const timer = setTimeout(() => resolve(-1), 60000);
          client.socket.on("message", (data) => {
            const event = JSON.parse(data.toString()) as { type: string; seq?: number };
            if (event.type === "ball" && typeof event.seq === "number" && event.seq > baseline) {
              const record = client.balls.find((ball) => ball.seq === event.seq);
              if (record) {
                clearTimeout(timer);
                resolve(record.receivedAt);
                return;
              }
            }
          });
        }),
    );
    const arrivals = await Promise.all(ballPromises);
    for (const client of clients) {
      client.socket.close();
    }
    const delivered = arrivals.filter((stamp) => stamp > 0);
    expect(delivered.length).toBe(clientCount);
    const spread = Math.max(...delivered) - Math.min(...delivered);
    expect(spread).toBeLessThan(1000);
  }, 120000);
});
