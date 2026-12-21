import type { BallPayload, WsServerEvent } from "./types.js";

export interface BallRow {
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
  battingTeam: string;
  bowlingTeam: string;
  target: number | null;
  createdAt: Date;
}

export function toBallEvent(row: BallRow, commentary: string | null = null): WsServerEvent {
  const payload: BallPayload = {
    seq: row.seq,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.inningsNumber,
    over: row.overNumber,
    ballLabel: row.ballLabel,
    event: row.event as BallPayload["event"],
    runsBat: row.runsBat,
    runsExtra: row.runsExtra,
    extrasType: row.extrasType,
    isLegal: row.isLegal,
    isWicket: row.isWicket,
    wicketType: row.wicketType,
    batsman: row.batsman,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    teamRuns: row.teamRuns,
    teamWickets: row.teamWickets,
    legalBalls: row.legalBalls,
    battingTeam: row.battingTeam,
    bowlingTeam: row.bowlingTeam,
    overRuns: row.overRuns,
    target: row.target,
    overComplete: row.overComplete,
    inningsComplete: row.inningsComplete,
    commentary,
    createdAt: row.createdAt.toISOString(),
  };
  return { type: "ball", ...payload };
}
