import { spawn } from "node:child_process";

const role = process.env.KRIKBUZZ_ROLE === "worker" ? "worker" : "api";
const entry = role === "worker" ? "apps/worker/dist/worker.js" : "apps/api/dist/server.js";
const child = spawn(process.execPath, [entry], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => child.kill("SIGINT"));
