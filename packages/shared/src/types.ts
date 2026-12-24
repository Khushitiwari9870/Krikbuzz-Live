export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"] as const;

export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export type PredictionStatus = "PENDING" | "EXACT" | "ADJACENT" | "MISSED";

export type UserRole = "FAN" | "ADMIN";

export type BallEventType =
  | "DOT"
  | "SINGLE"
  | "DOUBLE"
  | "TRIPLE"
  | "FOUR"
  | "SIX"
  | "WICKET"
  | "WIDE"
  | "NO_BALL"
  | "BYE"
  | "LEG_BYE";

export interface UserPayload {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface BallPayload {
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballLabel: string;
  event: BallEventType;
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
  battingTeam: string;
  bowlingTeam: string;
  overRuns: number;
  target: number | null;
  overComplete: boolean;
  inningsComplete: boolean;
  commentary: string | null;
  createdAt: string;
}

export interface BatterScorePayload {
  name: string;
  runs: number;
  balls: number;
}

export interface ScoreboardPayload {
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversText: string;
  oversLimit: number;
  runRate: number;
  extras: number;
  target: number | null;
  status: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  firstInningsRuns: number | null;
  batters: BatterScorePayload[];
  updatedAt: string;
}

export interface ChatMessagePayload {
  id: string;
  matchId: string;
  text: string;
  user: Pick<UserPayload, "id" | "name">;
  createdAt: string;
}

export interface LeaderboardEntryPayload {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactCount: number;
  adjacentCount: number;
  settledCount: number;
}

export interface MatchSummaryPayload {
  matchId: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  status: string;
  cycle: number;
  innings: number;
  oversLimit: number;
  currentSeq: number;
  updatedAt: string;
}

export interface PredictionPayload {
  id: string;
  matchId: string;
  userId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: PredictionStatus;
  points: number;
  actualRuns: number | null;
  settledAt: string | null;
  createdAt: string;
}

export interface InningsSummaryPayload {
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  oversText: string;
  highlights: string[];
}

export type WsServerEvent =
  | ({ type: "ball" } & BallPayload)
  | { type: "commentary"; matchId: string; seq: number; text: string; provider: string }
  | { type: "chat"; matchId: string; message: ChatMessagePayload }
  | { type: "summary"; matchId: string; summary: InningsSummaryPayload }
  | { type: "welcome"; matchId: string; serverTime: string; replayFrom: number }
  | { type: "synced"; matchId: string; lastSeq: number }
  | { type: "heartbeat"; matchId: string; serverTime: string }
  | { type: "error"; message: string };

export interface AuthResponse {
  token: string;
  user: UserPayload;
}

export interface ApiListResponse<T> {
  balls?: T[];
  matches?: MatchSummaryPayload[];
  leaderboard?: LeaderboardEntryPayload[];
  messages?: ChatMessagePayload[];
  predictions?: PredictionPayload[];
}

export const DEMO_MATCH_ID = "demo";
export const DEFAULT_OVERS_LIMIT = 20;
export const LEGAL_BALLS_PER_OVER = 6;
export const MAX_CHAT_LENGTH = 300;
export const CHAT_RATE_LIMIT_WINDOW_SECONDS = 10;
export const CHAT_RATE_LIMIT_MAX = 5;
export const MAX_BALLS_REPLAY = 600;
