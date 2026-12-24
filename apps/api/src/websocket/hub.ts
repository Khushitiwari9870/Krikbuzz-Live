import type { Duplex } from "node:stream";
import type { IncomingMessage, Server } from "node:http";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import type { FastifyInstance } from "fastify";
import { getSubscriber } from "../plugins/redis.js";
import { createBallEventListener, type PgEventListener } from "../plugins/pg-listener.js";
import { env } from "../config/env.js";
import { logger } from "../plugins/logger.js";
import { prisma } from "@krikbuzz/database";
import { matchEventsChannel, toBallEvent, MAX_BALLS_REPLAY, DEMO_MATCH_ID, type WsServerEvent, type BallRow } from "@krikbuzz/shared";

const MATCH_CACHE_TTL_MS = 60000;

interface HubConnection {
  ws: WebSocket;
  matchId: string;
  ip: string;
  lastSeq: number;
  live: boolean;
  buffer: WsServerEvent[];
  pongAt: number;
  closed: boolean;
}

const MATCH_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export class LiveHub {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly connections = new Set<HubConnection>();
  private readonly perMatch = new Map<string, Set<HubConnection>>();
  private readonly perIp = new Map<string, number>();
  private readonly subscriptionPromises = new Map<string, Promise<boolean>>();
  private readonly subscribed = new Set<string>();
  private readonly firstSeenSeq = new Map<string, number>();
  private readonly matchLatestSeq = new Map<string, number>();
  private readonly matchExistence = new Map<string, { valid: boolean; expiry: number }>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private ballListener: PgEventListener | null = null;
  private shuttingDown = false;

  attach(server: Server): void {
    server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      void this.handleUpgrade(request, socket, head);
    });
    this.wss.on("connection", () => {});
    this.heartbeatTimer = setInterval(() => this.runHeartbeat(), env.WS_HEARTBEAT_MS);
    this.heartbeatTimer.unref();
    const subscriber = getSubscriber();
    subscriber.on("message", (channel: string, message: string) => {
      this.onRedisMessage(channel, message);
    });
    this.ballListener = createBallEventListener();
    this.ballListener.start((message) => {
      this.onBallNotification(message);
    });
  }

  private onBallNotification(message: string): void {
    let event: WsServerEvent;
    try {
      event = JSON.parse(message) as WsServerEvent;
    } catch {
      return;
    }
    if (event.type !== "ball") {
      return;
    }
    if (!this.firstSeenSeq.has(event.matchId)) {
      this.firstSeenSeq.set(event.matchId, event.seq);
    }
    const knownMax = this.matchLatestSeq.get(event.matchId);
    if (knownMax === undefined || event.seq > knownMax) {
      this.matchLatestSeq.set(event.matchId, event.seq);
    }
    this.broadcastLocal(event.matchId, event);
  }

  private async handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    let url: URL;
    try {
      url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    } catch {
      this.rejectUpgrade(socket, 400, "Malformed request");
      return;
    }
    if (url.pathname !== "/ws") {
      this.rejectUpgrade(socket, 404, "Unknown websocket path");
      return;
    }
    const matchId = url.searchParams.get("matchId") ?? "";
    const sinceParam = url.searchParams.get("since") ?? "0";
    if (!MATCH_ID_PATTERN.test(matchId)) {
      this.rejectUpgrade(socket, 400, "Invalid matchId");
      return;
    }
    const since = Number(sinceParam);
    if (!Number.isInteger(since) || since < 0) {
      this.rejectUpgrade(socket, 400, "Invalid since parameter");
      return;
    }
    if (this.connections.size >= env.WS_MAX_CLIENTS) {
      this.rejectUpgrade(socket, 503, "Server at maximum capacity");
      return;
    }
    const ip = this.extractIp(request);
    if ((this.perIp.get(ip) ?? 0) >= env.WS_PER_IP_LIMIT) {
      this.rejectUpgrade(socket, 429, "Too many connections from this address");
      return;
    }
    const matchKnown = await this.isKnownMatch(matchId);
    if (!matchKnown) {
      this.rejectUpgrade(socket, 404, "Match not found");
      return;
    }
    if (this.shuttingDown) {
      this.rejectUpgrade(socket, 503, "Server is shutting down");
      return;
    }
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.registerConnection(ws, matchId, since, ip);
    });
  }

  private async isKnownMatch(matchId: string): Promise<boolean> {
    const cached = this.matchExistence.get(matchId);
    if (cached && cached.expiry > Date.now()) {
      return cached.valid;
    }
    try {
      const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
      const valid = match !== null;
      this.matchExistence.set(matchId, { valid, expiry: Date.now() + MATCH_CACHE_TTL_MS });
      return valid;
    } catch {
      if (cached) {
        return cached.valid;
      }
      return DEMO_MATCH_ID === matchId;
    }
  }

  private registerConnection(ws: WebSocket, matchId: string, since: number, ip: string): void {
    const connection: HubConnection = {
      ws,
      matchId,
      ip,
      lastSeq: since,
      live: false,
      buffer: [],
      pongAt: Date.now(),
      closed: false,
    };
    this.connections.add(connection);
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    let matchSet = this.perMatch.get(matchId);
    if (!matchSet) {
      matchSet = new Set();
      this.perMatch.set(matchId, matchSet);
    }
    matchSet.add(connection);

    ws.on("pong", () => {
      connection.pongAt = Date.now();
    });
    ws.on("message", (data: RawData) => {
      const text = data.toString();
      if (text === "ping") {
        this.send(connection, { type: "heartbeat", matchId, serverTime: new Date().toISOString() });
      }
    });
    ws.on("close", () => {
      this.removeConnection(connection);
    });
    ws.on("error", () => {
      this.removeConnection(connection);
      try {
        ws.terminate();
      } catch {
        return;
      }
    });

    this.send(connection, {
      type: "welcome",
      matchId,
      serverTime: new Date().toISOString(),
      replayFrom: since,
    });

    void this.start(connection);
  }

  private async start(connection: HubConnection): Promise<void> {
    try {
      const subscribed = await this.ensureSubscription(connection.matchId);
      if (!subscribed) {
        logger.warn({ matchId: connection.matchId }, "websocket live subscription unavailable, replay continues");
      }
      if (connection.closed) {
        return;
      }
      const instanceMax = this.matchLatestSeq.get(connection.matchId);
      if (instanceMax !== undefined && connection.lastSeq > instanceMax) {
        connection.lastSeq = instanceMax;
      }
      await this.replay(connection);
      if (connection.closed) {
        return;
      }
      const pending = connection.buffer;
      connection.buffer = [];
      connection.live = true;
      this.deliverPending(connection, pending);
      this.send(connection, {
        type: "synced",
        matchId: connection.matchId,
        lastSeq: connection.lastSeq,
      });
    } catch (error) {
      logger.error({ err: error, matchId: connection.matchId }, "websocket replay failed");
      if (!connection.closed) {
        this.send(connection, { type: "error", message: "Unable to replay match events" });
        try {
          connection.ws.close(1011, "replay failed");
        } catch {
          return;
        }
      }
    }
  }

  private async replay(connection: HubConnection): Promise<void> {
    const firstSeen = this.firstSeenSeq.get(connection.matchId) ?? Number.POSITIVE_INFINITY;
    if (connection.lastSeq >= firstSeen) {
      return;
    }
    const result = await prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({ where: { id: connection.matchId } });
      if (!match) {
        return null;
      }
      const highWater = match.currentSeq;
      const windowStart = Math.max(connection.lastSeq, highWater - MAX_BALLS_REPLAY);
      const balls = await tx.ball.findMany({
        where: { matchId: connection.matchId, seq: { gt: windowStart, lte: highWater } },
        orderBy: { seq: "desc" },
        take: MAX_BALLS_REPLAY,
        include: { commentary: true, innings: true },
      });
      return { highWater, balls: balls.reverse() };
    });
    if (!result) {
      throw new Error("match vanished during replay");
    }
    for (const ball of result.balls) {
      if (connection.closed) {
        return;
      }
      if (ball.seq <= connection.lastSeq) {
        continue;
      }
      connection.lastSeq = ball.seq;
      this.send(connection, toBallEvent(this.toRow(ball), ball.commentary?.text ?? null));
    }
    if (connection.lastSeq > result.highWater) {
      connection.lastSeq = result.highWater;
    }
  }

  private deliverPending(connection: HubConnection, pending: WsServerEvent[]): void {
    const ballEvents = pending.filter((event) => event.type === "ball");
    const otherEvents = pending.filter((event) => event.type !== "ball");
    ballEvents.sort((a, b) => a.seq - b.seq);
    for (const event of [...ballEvents, ...otherEvents]) {
      if (connection.closed) {
        return;
      }
      this.deliver(connection, event);
    }
  }

  private ensureSubscription(matchId: string): Promise<boolean> {
    const channel = matchEventsChannel(matchId);
    if (this.subscribed.has(channel)) {
      return Promise.resolve(true);
    }
    const existing = this.subscriptionPromises.get(channel);
    if (existing) {
      return existing;
    }
    const promise = getSubscriber()
      .subscribe(channel)
      .then(() => {
        this.subscribed.add(channel);
        this.subscriptionPromises.delete(channel);
        return true;
      })
      .catch(() => false);
    this.subscriptionPromises.set(channel, promise);
    return promise;
  }

  private onRedisMessage(channel: string, message: string): void {
    if (!channel.startsWith("match:") || !channel.endsWith(":events")) {
      return;
    }
    const matchId = channel.slice("match:".length, channel.length - ":events".length);
    if (!MATCH_ID_PATTERN.test(matchId)) {
      return;
    }
    let event: WsServerEvent;
    try {
      event = JSON.parse(message) as WsServerEvent;
    } catch {
      return;
    }
    if (event.type === "ball") {
      if (!this.firstSeenSeq.has(matchId)) {
        this.firstSeenSeq.set(matchId, event.seq);
      }
      const knownMax = this.matchLatestSeq.get(matchId);
      if (knownMax === undefined || event.seq > knownMax) {
        this.matchLatestSeq.set(matchId, event.seq);
      }
    }
    const connections = this.perMatch.get(matchId);
    if (!connections) {
      return;
    }
    for (const connection of connections) {
      this.deliver(connection, event);
    }
  }

  private deliver(connection: HubConnection, event: WsServerEvent): void {
    if (connection.closed) {
      return;
    }
    if (event.type === "ball") {
      if (event.seq <= connection.lastSeq) {
        return;
      }
    }
    if (!connection.live) {
      connection.buffer.push(event);
      return;
    }
    if (event.type === "ball") {
      connection.lastSeq = event.seq;
    }
    this.send(connection, event);
  }

  private send(connection: HubConnection, event: WsServerEvent): void {
    try {
      if (connection.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      if (connection.ws.bufferedAmount > env.WS_BUFFER_LIMIT_BYTES) {
        logger.warn({ matchId: connection.matchId }, "websocket backpressure limit reached, terminating connection");
        connection.ws.terminate();
        this.removeConnection(connection);
        return;
      }
      connection.ws.send(JSON.stringify(event));
    } catch {
      this.removeConnection(connection);
    }
  }

  private removeConnection(connection: HubConnection): void {
    if (connection.closed) {
      return;
    }
    connection.closed = true;
    this.connections.delete(connection);
    const count = this.perIp.get(connection.ip) ?? 1;
    if (count <= 1) {
      this.perIp.delete(connection.ip);
    } else {
      this.perIp.set(connection.ip, count - 1);
    }
    const matchSet = this.perMatch.get(connection.matchId);
    if (matchSet) {
      matchSet.delete(connection);
      if (matchSet.size === 0) {
        this.perMatch.delete(connection.matchId);
        this.firstSeenSeq.delete(connection.matchId);
        const channel = matchEventsChannel(connection.matchId);
        this.subscribed.delete(channel);
        void getSubscriber()
          .unsubscribe(channel)
          .catch(() => false);
      }
    }
  }

  private runHeartbeat(): void {
    const now = Date.now();
    for (const connection of this.connections) {
      if (now - connection.pongAt > env.WS_HEARTBEAT_MS * 3) {
        try {
          connection.ws.terminate();
        } catch {
          continue;
        }
        this.removeConnection(connection);
        continue;
      }
      try {
        connection.ws.ping();
      } catch {
        this.removeConnection(connection);
      }
    }
  }

  private rejectUpgrade(socket: Duplex, status: number, reason: string): void {
    const statusText = status === 400 ? "Bad Request" : status === 404 ? "Not Found" : status === 429 ? "Too Many Requests" : "Service Unavailable";
    socket.write(`HTTP/1.1 ${status} ${statusText}\r\nConnection: close\r\nContent-Length: ${reason.length}\r\n\r\n${reason}`);
    socket.destroy();
  }

  private extractIp(request: IncomingMessage): string {
    const forwarded = request.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length > 0) {
      return forwarded.split(",")[0]?.trim() ?? "unknown";
    }
    if (Array.isArray(forwarded) && forwarded.length > 0) {
      return forwarded[0]?.trim() ?? "unknown";
    }
    return request.socket.remoteAddress ?? "unknown";
  }

  private toRow(ball: {
    matchId: string;
    seq: number;
    cycle: number;
    inningsNumber: number;
    overNumber: number;
    ballLabel: string;
    event: string;
    runsBat: number;
    runsExtra: number;
    extrasType: string | null;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: string | null;
    batsman: string;
    nonStriker: string;
    bowler: string;
    teamRuns: number;
    teamWickets: number;
    legalBalls: number;
    overRuns: number;
    overComplete: boolean;
    inningsComplete: boolean;
    createdAt: Date;
    innings: { battingTeam: string; bowlingTeam: string; target: number | null };
  }): BallRow {
    return {
      matchId: ball.matchId,
      seq: ball.seq,
      cycle: ball.cycle,
      inningsNumber: ball.inningsNumber,
      overNumber: ball.overNumber,
      ballLabel: ball.ballLabel,
      event: ball.event,
      runsBat: ball.runsBat,
      runsExtra: ball.runsExtra,
      extrasType: ball.extrasType,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      batsman: ball.batsman,
      nonStriker: ball.nonStriker,
      bowler: ball.bowler,
      teamRuns: ball.teamRuns,
      teamWickets: ball.teamWickets,
      legalBalls: ball.legalBalls,
      overRuns: ball.overRuns,
      overComplete: ball.overComplete,
      inningsComplete: ball.inningsComplete,
      battingTeam: ball.innings.battingTeam,
      bowlingTeam: ball.innings.bowlingTeam,
      target: ball.innings.target,
      createdAt: ball.createdAt,
    };
  }

  broadcastLocal(matchId: string, event: WsServerEvent): void {
    const connections = this.perMatch.get(matchId);
    if (!connections) {
      return;
    }
    for (const connection of connections) {
      this.deliver(connection, event);
    }
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ballListener) {
      await this.ballListener.stop();
      this.ballListener = null;
    }
    const channels = [...this.subscribed];
    this.subscribed.clear();
    await Promise.allSettled(channels.map((channel) => getSubscriber().unsubscribe(channel)));
    for (const connection of this.connections) {
      this.send(connection, { type: "error", message: "Server is shutting down, please reconnect" });
      try {
        connection.ws.close(1001, "server shutdown");
      } catch {
        continue;
      }
    }
    this.connections.clear();
    this.perMatch.clear();
    return new Promise((resolve) => {
      this.wss.close(() => resolve());
    });
  }

  get connectionCount(): number {
    return this.connections.size;
  }
}

export const hub = new LiveHub();
