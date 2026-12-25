export function matchEventsChannel(matchId: string): string {
  return `match:${matchId}:events`;
}

export function simulatorCommandChannel(matchId: string): string {
  return `match:${matchId}:simulator:commands`;
}

export function simulatorLockKey(matchId: string): string {
  return `simulator:lock:${matchId}`;
}

export function simulatorPausedKey(matchId: string): string {
  return `simulator:paused:${matchId}`;
}

export function simulatorIntervalKey(matchId: string): string {
  return `simulator:interval:${matchId}`;
}

export function chatRateKey(userId: string, matchId: string, windowBucket: number): string {
  return `chat:rate:${matchId}:${userId}:${windowBucket}`;
}

export const COMMENTARY_QUEUE = "krikbuzz-commentary";
export const SUMMARY_QUEUE = "krikbuzz-summary";
export const WICKET_PUSH_QUEUE = "krikbuzz-wicket-push";
