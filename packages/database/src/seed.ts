import { config } from "dotenv";

const candidates = [`${process.cwd()}/../../.env`, `${process.cwd()}/../.env`, `${process.cwd()}/.env`];
for (const path of candidates) {
  config({ path, quiet: true });
}

import { prisma } from "./index.js";
import { AWAY_TEAM, HOME_TEAM } from "@krikbuzz/shared";
import { DEMO_MATCH_ID, DEFAULT_OVERS_LIMIT } from "@krikbuzz/shared";

async function ensureMatch() {
  const existing = await prisma.match.findUnique({ where: { id: DEMO_MATCH_ID } });
  if (existing) return existing;
  return prisma.match.create({
    data: {
      id: DEMO_MATCH_ID,
      title: `${HOME_TEAM.name} vs ${AWAY_TEAM.name}`,
      homeTeam: HOME_TEAM.name,
      awayTeam: AWAY_TEAM.name,
      oversLimit: DEFAULT_OVERS_LIMIT,
      status: "live",
    },
  });
}

async function ensureLiveInnings() {
  const match = await ensureMatch();
  const live = await prisma.innings.findFirst({
    where: { matchId: match.id, status: "LIVE" },
  });
  if (live) return live;
  const latest = await prisma.innings.findFirst({
    where: { matchId: match.id },
    orderBy: [{ cycle: "desc" }, { number: "desc" }],
  });
  if (latest && latest.status === "LIVE") return latest;
  const cycle = latest ? latest.cycle : 1;
  return prisma.innings.create({
    data: {
      matchId: match.id,
      cycle,
      number: 1,
      battingTeam: HOME_TEAM.name,
      bowlingTeam: AWAY_TEAM.name,
      striker: HOME_TEAM.players[0] as string,
      nonStriker: HOME_TEAM.players[1] as string,
      currentBowler: AWAY_TEAM.players[0] as string,
      nextBatsmanIndex: 2,
      target: null,
    },
  });
}

async function main() {
  const match = await ensureMatch();
  await ensureLiveInnings();
  console.log(`seeded match ${match.id}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
