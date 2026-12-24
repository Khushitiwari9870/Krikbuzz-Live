import { WS_BASE, MATCH_ID } from "./api";

export type SocketStatus = "connecting" | "live" | "reconnecting" | "offline";

export interface LiveEvents {
  onStatus: (status: SocketStatus, attempts: number) => void;
  onBall: (seq: number, payload: unknown) => void;
  onCommentary: (seq: number, text: string, provider: string) => void;
  onChat: (message: unknown) => void;
  onSummary: (summary: unknown) => void;
  onSynced: (lastSeq: number) => void;
}

export class LiveSocket {
  private events: LiveEvents;
  private lastSeq = 0;
  private attempts = 0;
  private socket: WebSocket | null = null;
  private closedByClient = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private appHeartbeat: ReturnType<typeof setInterval> | null = null;
  private lastServerEventAt = 0;

  constructor(events: LiveEvents) {
    this.events = events;
  }

  start(fromSeq: number): void {
    this.lastSeq = fromSeq;
    this.closedByClient = false;
    this.connect();
  }

  get currentSeq(): number {
    return this.lastSeq;
  }

  private connect(): void {
    if (typeof window === "undefined") return;
    this.events.onStatus(this.attempts === 0 ? "connecting" : "reconnecting", this.attempts);
    const url = `${WS_BASE}?matchId=${MATCH_ID}&since=${this.lastSeq}`;
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      this.attempts = 0;
      this.lastServerEventAt = Date.now();
      this.events.onStatus("live", 0);
      this.startHeartbeat();
    };

    socket.onmessage = (message) => {
      this.lastServerEventAt = Date.now();
      this.handleMessage(message.data);
    };

    socket.onclose = () => {
      this.stopHeartbeat();
      if (this.closedByClient) {
        return;
      }
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      try {
        socket.close();
      } catch {
        return;
      }
    };
  }

  private handleMessage(raw: string): void {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = event.type;
    if (type === "ball") {
      const seq = Number(event.seq);
      if (!Number.isInteger(seq) || seq <= this.lastSeq) {
        return;
      }
      this.lastSeq = seq;
      this.events.onBall(seq, event);
      return;
    }
    if (type === "commentary") {
      this.events.onCommentary(Number(event.seq), String(event.text ?? ""), String(event.provider ?? "engine"));
      return;
    }
    if (type === "chat") {
      this.events.onChat(event.message);
      return;
    }
    if (type === "summary") {
      this.events.onSummary(event.summary);
      return;
    }
    if (type === "synced") {
      this.events.onSynced(this.lastSeq);
      return;
    }
    if (type === "heartbeat" || type === "welcome") {
      return;
    }
    if (type === "error") {
      this.events.onStatus("reconnecting", this.attempts);
    }
  }

  private scheduleReconnect(): void {
    this.events.onStatus(this.attempts === 0 ? "offline" : "reconnecting", this.attempts);
    this.attempts += 1;
    const base = Math.min(1000 * 2 ** Math.min(this.attempts - 1, 5), 15000);
    const delay = base * (0.7 + Math.random() * 0.6);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.appHeartbeat = setInterval(() => {
      if (Date.now() - this.lastServerEventAt > 45000) {
        try {
          this.socket?.close();
        } catch {
          return;
        }
        return;
      }
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send("ping");
      }
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.appHeartbeat) {
      clearInterval(this.appHeartbeat);
      this.appHeartbeat = null;
    }
  }

  stop(): void {
    this.closedByClient = true;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.socket?.close();
    } catch {
      return;
    }
    this.socket = null;
  }
}
