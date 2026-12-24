import WebSocket from "ws";

const API_BASE = process.env.KRIKBUZZ_API_BASE ?? "https://api-production-9ecb7637.up.railway.app/api";
const WS_BASE = process.env.KRIKBUZZ_WS_BASE ?? API_BASE.replace(/^http/, "ws").replace(/\/api$/, "/ws");
const CLIENTS = Number(process.env.CLIENTS ?? 50);
const DURATION_MS = Number(process.env.DURATION_MS ?? 45000);

async function measureHttp() {
  const endpoints = ["/health", "/matches", "/matches/demo/state", "/matches/demo/leaderboard"];
  for (const endpoint of endpoints) {
    const timings = [];
    for (let i = 0; i < 10; i += 1) {
      const start = performance.now();
      const response = await fetch(`${API_BASE}${endpoint}`);
      await response.text();
      timings.push(performance.now() - start);
    }
    timings.sort((a, b) => a - b);
    const avg = timings.reduce((sum, value) => sum + value, 0) / timings.length;
    console.log(`http ${endpoint}: avg ${avg.toFixed(0)}ms p50 ${timings[5]?.toFixed(0)}ms p95 ${timings[Math.floor(timings.length * 0.95) - 1]?.toFixed(0)}ms`);
  }
}

function runFanout() {
  return new Promise((resolve) => {
    const clients = new Map();
    const errSeen = new Set();
    let connected = 0;
    let ballCount = 0;
    const latencies = [];
    let firstBallAt = 0;

    const finish = () => {
      for (const socket of clients.values()) {
        try {
          socket.close();
        } catch {
          continue;
        }
      }
      latencies.sort((a, b) => a - b);
      const avg = latencies.length > 0 ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length : 0;
      const p95 = latencies.length > 1 ? latencies[Math.floor(latencies.length * 0.95) - 1] : 0;
      const max = latencies.length > 0 ? latencies[latencies.length - 1] : 0;
      const underOneSecond = latencies.filter((value) => value < 1000).length;
      console.log(
        `ws fanout: clients=${clients.size}/${CLIENTS} connected=${connected} balls=${ballCount} latency avg=${avg.toFixed(0)}ms p95=${p95.toFixed(0)}ms max=${max.toFixed(0)}ms under1s=${underOneSecond}/${latencies.length} errors=${[...errSeen].slice(0, 2).join(" | ")}`,
      );
      resolve(null);
    };

    setTimeout(finish, DURATION_MS);

    for (let index = 0; index < CLIENTS; index += 1) {
      const socket = new WebSocket(`${WS_BASE}?matchId=demo&since=100000000`);
      clients.set(index, socket);
      socket.on("open", () => {
        connected += 1;
      });
      socket.on("error", (e) => { if (!errSeen.has(e.message)) errSeen.add(e.message); });
      socket.on("message", (data) => {
        const event = JSON.parse(data.toString());
        if (event.type === "ball") {
          if (!firstBallAt) {
            firstBallAt = Date.now();
          }
          const receivedAt = Date.now();
          const createdAt = new Date(event.createdAt).getTime();
          if (Number.isFinite(createdAt)) {
            latencies.push(receivedAt - createdAt);
          }
          ballCount += 1;
        }
      });
    }
  });
}

console.log(`load test against ${API_BASE} with ${CLIENTS} websocket clients for ${DURATION_MS}ms`);
await measureHttp();
await runFanout();
console.log("load test complete");
process.exit(0);
