import { Client } from "pg";
import { env } from "../config/env.js";
import { logger } from "../plugins/logger.js";

const BALL_EVENT_CHANNEL = "krikbuzz_ball_events";

let globalForNotify = globalThis as unknown as { krikbuzzBallNotifier?: BallNotifier };

export class BallNotifier {
  private client: Client | null = null;
  private connecting: Promise<void> | null = null;

  async send(message: string): Promise<void> {
    const client = await this.ensureClient();
    try {
      await client.query("SELECT pg_notify($1, $2)", [BALL_EVENT_CHANNEL, message]);
    } catch {
      this.client = null;
    }
  }

  private async ensureClient(): Promise<Client> {
    if (this.client) {
      return this.client;
    }
    if (!this.connecting) {
      this.connecting = (async () => {
        const client = new Client({ connectionString: env.DIRECT_URL, connectionTimeoutMillis: 10000 });
        client.on("error", () => {
          this.client = null;
        });
        await client.connect();
        this.client = client;
      })().catch((error: unknown) => {
        logger.warn({ err: error }, "ball notifier connection failed");
        this.client = null;
      }).finally(() => {
        this.connecting = null;
      });
    }
    await this.connecting;
    if (!this.client) {
      throw new Error("ball notifier unavailable");
    }
    return this.client;
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    if (client) {
      try {
        await client.end();
      } catch {
        return;
      }
    }
  }
}

export function getBallNotifier(): BallNotifier {
  if (!globalForNotify.krikbuzzBallNotifier) {
    globalForNotify.krikbuzzBallNotifier = new BallNotifier();
  }
  return globalForNotify.krikbuzzBallNotifier;
}

export { BALL_EVENT_CHANNEL };
