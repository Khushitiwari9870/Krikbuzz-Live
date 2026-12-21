import { LEGAL_BALLS_PER_OVER, PREDICTION_BUCKETS, type PredictionBucket } from "./types.js";

export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / LEGAL_BALLS_PER_OVER)}.${legalBalls % LEGAL_BALLS_PER_OVER}`;
}

export function legalBallsFromOversText(text: string): number {
  const [overs, balls] = text.split(".");
  return Number(overs) * LEGAL_BALLS_PER_OVER + Number(balls);
}

export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round((runs * LEGAL_BALLS_PER_OVER * 10) / legalBalls) / 10;
}

export function bucketOf(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function bucketPoints(predicted: PredictionBucket, actual: PredictionBucket): number {
  const predictedIndex = PREDICTION_BUCKETS.indexOf(predicted);
  const actualIndex = PREDICTION_BUCKETS.indexOf(actual);
  const distance = Math.abs(predictedIndex - actualIndex);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

export function statusForPoints(points: number): "EXACT" | "ADJACENT" | "MISSED" {
  if (points >= 10) return "EXACT";
  if (points > 0) return "ADJACENT";
  return "MISSED";
}

export function ballLabel(overNumber: number, legalBallsIntoOver: number, isLegal: boolean): string {
  const pending = (legalBallsIntoOver % LEGAL_BALLS_PER_OVER) + 1;
  return `${overNumber}.${pending}`;
}

export function isBoundaryEvent(event: string): boolean {
  return event === "FOUR" || event === "SIX";
}

export function shortEventLabel(event: string): string {
  switch (event) {
    case "DOT":
      return "•";
    case "SINGLE":
      return "1";
    case "DOUBLE":
      return "2";
    case "TRIPLE":
      return "3";
    case "FOUR":
      return "4";
    case "SIX":
      return "6";
    case "WICKET":
      return "W";
    case "WIDE":
      return "wd";
    case "NO_BALL":
      return "nb";
    case "BYE":
      return "b";
    case "LEG_BYE":
      return "lb";
    default:
      return event;
  }
}
