import http from "k6/http";
import { check, sleep } from "k6";
import ws from "k6/ws";
import { Counter } from "k6/metrics";

const BASE_URL = __ENV.KRIKBUZZ_BASE_URL ?? "https://api-production-9ecb7637.up.railway.app";
const WS_URL = (BASE_URL.replace("https://", "wss://")) + "/ws";
const ballsReceived = new Counter("krikbuzz_balls_received");
const ballsUnderOneSecond = new Counter("krikbuzz_balls_under_one_second");

export const options = {
  scenarios: {
    rest_readers: {
      executor: "constant-vus",
      vus: 20,
      duration: "60s",
      exec: "restReader",
    },
    ws_fans: {
      executor: "constant-vus",
      vus: 50,
      duration: "60s",
      exec: "wsFan",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<2000"],
    checks: ["rate>0.99"],
  },
};

export function restReader() {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    "health ok": (response) => response.status === 200 && response.json("status") === "ok",
  });
  const matches = http.get(`${BASE_URL}/api/matches`);
  check(matches, {
    "matches listed": (response) => response.status === 200,
  });
  const state = http.get(`${BASE_URL}/api/matches/demo/state`);
  check(state, {
    "state returned": (response) => response.status === 200,
  });
  sleep(1);
}

export function wsFan() {
  const response = ws.connect(`${WS_URL}?matchId=demo&since=0`, {}, (socket) => {
    socket.on("open", () => socket.send("ping"));
    socket.on("message", (data) => {
      try {
        const event = JSON.parse(data);
        if (event.type === "ball") {
          ballsReceived.add(1);
          const ageMs = Date.now() - new Date(event.createdAt).getTime();
          if (ageMs < 1000) {
            ballsUnderOneSecond.add(1);
          }
          if (event.type === "synced") {
            socket.close();
          }
        }
      } catch (error) {
        void error;
      }
    });
    socket.setTimeout(() => socket.close(), 55000);
  });
  check(response, { "ws connected": (status) => status === 101 });
}
