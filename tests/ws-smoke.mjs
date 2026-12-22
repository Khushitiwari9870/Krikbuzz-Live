import WebSocket from "ws";

const url = process.argv[2] ?? "wss://api-production-9ecb7637.up.railway.app/ws?matchId=demo&since=0";
const ws = new WebSocket(url);
let balls = 0;
const started = Date.now();

ws.on("open", () => {
  console.log("connected");
});

ws.on("message", (data) => {
  const event = JSON.parse(data.toString());
  if (event.type === "welcome") {
    console.log(`welcome replayFrom=${event.replayFrom}`);
    return;
  }
  if (event.type === "synced") {
    console.log(`synced lastSeq=${event.lastSeq}`);
    return;
  }
  if (event.type === "ball") {
    balls += 1;
    console.log(`ball seq=${event.seq} ${event.ballLabel} ${event.event} ${event.teamRuns}/${event.teamWickets}`);
    return;
  }
  console.log(`event ${event.type}`);
});

ws.on("error", (error) => {
  console.log(`error ${error.message}`);
  process.exit(1);
});

setTimeout(() => {
  console.log(`received ${balls} live balls in test window`);
  ws.close();
  process.exit(0);
}, Number(process.argv[3] ?? 15000));
