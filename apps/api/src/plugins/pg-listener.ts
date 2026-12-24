import { Client } from "pg";
import { env } from "../config/env.js";
import { logger } from "../plugins/logger.js";

const BALL_EVENT_CHANNEL = "krikbuzz_ball_events";

export interface PgEventListener {
  start: (handler: (message: string) => void) => void;
  stop: () => Promise<void>;
}

export function createBallEventListener(): PgEventListener {
  let client: Client | null = null;
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;

  async function connect(handler: (message: string) => void): Promise<void> {
    if (stopped) {
      return;
    }
    try {
      const connection = new Client({ connectionString: env.DIRECT_URL, connectionTimeoutMillis: 15000 });
      connection.on("error", () => {
        void connection.end().catch(() => undefined);
        scheduleReconnect(handler);
      });
      connection.on("end", () => {
        scheduleReconnect(handler);
      });
      await connection.connect();
      connection.on("notification", (message) => {
        if (message.channel === BALL_EVENT_CHANNEL && message.payload) {
          try {
            handler(message.payload);
          } catch {
            return;
          }
        }
      });
      await connection.query(`LISTEN ${BALL_EVENT_CHANNEL}`);
      client = connection;
      logger.info({ channel: BALL_EVENT_CHANNEL }, "postgres ball listener connected");
    } catch (error) {
      logger.warn({ err: error }, "postgres ball listener connect failed");
      scheduleReconnect(handler);
    }
  }

  function scheduleReconnect(handler: (message: string) => void): void {
    if (stopped || timer) {
      return;
    }
    client = null;
    timer = setTimeout(() => {
      timer = null;
      void connect(handler);
    }, 5000);
    timer.unref();
  }

  return {
    start(handler) {
      void connect(handler);
    },
    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const connection = client;
      client = null;
      if (connection) {
        try {
          await connection.end();
        } catch {
          return;
        }
      }
    }
  };
}

export { BALL_EVENT_CHANNEL };
