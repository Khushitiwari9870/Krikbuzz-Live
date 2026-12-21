import type { BallEventType } from "@krikbuzz/shared";

export interface DeliveryDecision {
  event: BallEventType;
  runsBat: number;
  runsExtra: number;
  extrasType: string | null;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
}

export type LegalWeights = Array<{ event: BallEventType; weight: number; isWicket: boolean }>;

const POWERPLAY: LegalWeights = [
  { event: "DOT", weight: 0.22, isWicket: false },
  { event: "SINGLE", weight: 0.3, isWicket: false },
  { event: "DOUBLE", weight: 0.09, isWicket: false },
  { event: "TRIPLE", weight: 0.01, isWicket: false },
  { event: "FOUR", weight: 0.18, isWicket: false },
  { event: "SIX", weight: 0.12, isWicket: false },
  { event: "WICKET", weight: 0.08, isWicket: true },
];

const MIDDLE: LegalWeights = [
  { event: "DOT", weight: 0.32, isWicket: false },
  { event: "SINGLE", weight: 0.34, isWicket: false },
  { event: "DOUBLE", weight: 0.1, isWicket: false },
  { event: "TRIPLE", weight: 0.01, isWicket: false },
  { event: "FOUR", weight: 0.13, isWicket: false },
  { event: "SIX", weight: 0.06, isWicket: false },
  { event: "WICKET", weight: 0.04, isWicket: true },
];

const DEATH: LegalWeights = [
  { event: "DOT", weight: 0.18, isWicket: false },
  { event: "SINGLE", weight: 0.22, isWicket: false },
  { event: "DOUBLE", weight: 0.08, isWicket: false },
  { event: "TRIPLE", weight: 0.01, isWicket: false },
  { event: "FOUR", weight: 0.22, isWicket: false },
  { event: "SIX", weight: 0.21, isWicket: false },
  { event: "WICKET", weight: 0.08, isWicket: true },
];

const WICKET_TYPES: Array<{ type: string; weight: number }> = [
  { type: "caught", weight: 0.35 },
  { type: "bowled", weight: 0.3 },
  { type: "lbw", weight: 0.15 },
  { type: "run out", weight: 0.1 },
  { type: "stumped", weight: 0.05 },
  { type: "caught and bowled", weight: 0.05 },
];

const WIDE_CHANCE = 0.04;
const NO_BALL_CHANCE = 0.025;
const BYE_CHANCE = 0.01;
const LEG_BYE_CHANCE = 0.012;

function pickWeighted<T extends { weight: number }>(entries: Array<T>): T {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) {
      return entry;
    }
  }
  return entries[entries.length - 1] as T;
}

export function runsForEvent(event: BallEventType): number {
  switch (event) {
    case "SINGLE":
      return 1;
    case "DOUBLE":
      return 2;
    case "TRIPLE":
      return 3;
    case "FOUR":
      return 4;
    case "SIX":
      return 6;
    default:
      return 0;
  }
}

export function decideDelivery(overNumber: number, oversLimit: number): DeliveryDecision {
  const roll = Math.random();
  if (roll < WIDE_CHANCE) {
    return { event: "WIDE", runsBat: 0, runsExtra: 1, extrasType: "WIDE", isLegal: false, isWicket: false, wicketType: null };
  }
  if (roll < WIDE_CHANCE + NO_BALL_CHANCE) {
    return { event: "NO_BALL", runsBat: 0, runsExtra: 1, extrasType: "NO_BALL", isLegal: false, isWicket: false, wicketType: null };
  }
  const byeRoll = Math.random();
  if (byeRoll < BYE_CHANCE) {
    return { event: "BYE", runsBat: 0, runsExtra: Math.random() < 0.7 ? 1 : 2, extrasType: "BYE", isLegal: true, isWicket: false, wicketType: null };
  }
  if (byeRoll < BYE_CHANCE + LEG_BYE_CHANCE) {
    return { event: "LEG_BYE", runsBat: 0, runsExtra: Math.random() < 0.75 ? 1 : 2, extrasType: "LEG_BYE", isLegal: true, isWicket: false, wicketType: null };
  }
  const weights = overNumber <= 6 ? POWERPLAY : overNumber <= Math.floor(oversLimit * 0.75) ? MIDDLE : DEATH;
  const chosen = pickWeighted(weights);
  if (chosen.isWicket) {
    return { event: "WICKET", runsBat: 0, runsExtra: 0, extrasType: null, isLegal: true, isWicket: true, wicketType: pickWeighted(WICKET_TYPES).type };
  }
  return {
    event: chosen.event,
    runsBat: runsForEvent(chosen.event),
    runsExtra: 0,
    extrasType: null,
    isLegal: true,
    isWicket: false,
    wicketType: null,
  };
}
