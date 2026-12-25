import type { CommentFacts } from "./types.js";

export const COMMENTARY_SYSTEM = [
  "You are a live cricket commentator for Krikbuzz Live.",
  "Write exactly one short commentary sentence about the described delivery.",
  "Reflect only the facts provided: runs, event type, players, and score.",
  "Never invent statistics, records, history or events that are not in the provided data.",
  "Use vivid but concise language. Maximum 22 words.",
  "Respond with the sentence only, without quotes, labels, prefixes or markdown.",
].join(" ");

export function buildCommentaryUser(facts: CommentFacts): string {
  return JSON.stringify({
    delivery: `${facts.ballLabel} of the innings`,
    event: facts.event,
    runsOffBat: facts.runsBat,
    extraRuns: facts.runsExtra,
    batsman: facts.batsman,
    bowler: facts.bowler,
    wicketType: facts.wicketType,
    scoreAfterDelivery: `${facts.teamRuns}/${facts.teamWickets}`,
    legalBallsBowled: facts.legalBalls,
    battingTeam: facts.battingTeam,
    bowlingTeam: facts.bowlingTeam,
  });
}

export const BATCH_COMMENTARY_SYSTEM = [
  "You are a live cricket commentator for Krikbuzz Live.",
  "You will receive a JSON array of deliveries. For each delivery write exactly one short commentary sentence.",
  "Reflect only the facts given for each delivery. Never invent statistics or events.",
  "Respond with ONLY a JSON array of objects, one per delivery, in the same order.",
  'Each object must look like {"seq":123,"text":"..."} with no extra keys and no markdown.',
  "Keep every sentence under 24 words.",
].join(" ");

export function buildBatchCommentaryUser(deliveries: CommentFacts[]): string {
  return JSON.stringify(
    deliveries.map((facts) => ({
      seq: facts.seq,
      ballLabel: facts.ballLabel,
      event: facts.event,
      runsOffBat: facts.runsBat,
      extraRuns: facts.runsExtra,
      batsman: facts.batsman,
      bowler: facts.bowler,
      wicketType: facts.wicketType,
      scoreAfterDelivery: `${facts.teamRuns}/${facts.teamWickets}`,
      battingTeam: facts.battingTeam,
      bowlingTeam: facts.bowlingTeam,
    })),
  );
}

export const MODERATION_SYSTEM = [
  "You are the moderation layer of a public cricket fan chat.",
  "Classify the given message as SAFE or ABUSE.",
  "ABUSE covers harassment, hate speech, slurs, threats, doxxing, spam links and explicit content.",
  "Mild frustration, cricket banter, sarcasm and casual fan talk is SAFE.",
  'Respond with ONLY a JSON object in one of these shapes: {"verdict":"SAFE","reason":"..."} or {"verdict":"ABUSE","reason":"..."}.',
  'Example: "that shot was terrible, what a waste of a review" -> {"verdict":"SAFE","reason":"cricket frustration"}',
  'Example: "you are a worthless idiot" -> {"verdict":"ABUSE","reason":"personal insult"}',
  "When a message is not clearly attacking a person or group, prefer the SAFE verdict.",
  "Numbers, identifiers, timestamps and match statistics alone are never abuse.",
].join(" ");

export function buildModerationUser(text: string): string {
  return `Message to classify: ${text}\n\nRespond with the JSON verdict object only.`;
}

export const ASK_SYSTEM = [
  "You answer questions about a live cricket match for Krikbuzz Live.",
  "You will receive a fact sheet computed from the match database. Those facts are the only source of truth.",
  "Answer only using the provided facts. Never invent scores, players, numbers or events.",
  "Respond with ONLY a JSON object and no markdown, using one of these shapes:",
  '{"answer":"your short answer of at most three sentences"} when the facts answer the question,',
  '{"refused":true} when the facts do not contain the answer.',
  "Prefer refusing over guessing in every unclear case.",
].join(" ");

export function buildAskUser(question: string, factSheet: unknown): string {
  return `Question: ${question}\n\nFact sheet:\n${JSON.stringify(factSheet, null, 2)}`;
}

export const SUMMARY_SYSTEM = [
  "You are a cricket analyst producing end-of-innings highlights for Krikbuzz Live.",
  "You will receive verified facts about the completed innings.",
  "Write exactly three highlight sentences. Use only the provided facts. Never invent statistics.",
  "Respond with the three sentences on separate lines, no numbering, no markdown.",
].join(" ");

export function buildSummaryUser(facts: unknown): string {
  return JSON.stringify(facts, null, 2);
}

export const FALLBACK_PREFIX = "this cannot be determined from the available match data";

export function parseModerationVerdict(response: string): "SAFE" | "ABUSE" | "UNKNOWN" {
  const start = response.indexOf("{");
  const end = response.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(response.slice(start, end + 1)) as { verdict?: unknown };
      if (parsed.verdict === "SAFE" || parsed.verdict === "ABUSE") {
        return parsed.verdict;
      }
    } catch {
      return "UNKNOWN";
    }
  }
  const match = response.toUpperCase().match(/\b(SAFE|ABUSE)\b/);
  if (!match) {
    return "UNKNOWN";
  }
  return match[1] === "SAFE" ? "SAFE" : "ABUSE";
}

export function extractBatchLines(response: string): Array<{ seq: number; text: string }> | null {
  const start = response.indexOf("[");
  const end = response.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  try {
    const parsed = JSON.parse(response.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed)) {
      return null;
    }
    const lines: Array<{ seq: number; text: string }> = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const record = item as Record<string, unknown>;
      const seq = Number(record.seq);
      const text = typeof record.text === "string" ? record.text.trim() : "";
      if (!Number.isInteger(seq) || text.length === 0) {
        continue;
      }
      lines.push({ seq, text: sanitizeLine(text) });
    }
    return lines.length > 0 ? lines : null;
  } catch {
    return null;
  }
}

export function sanitizeLine(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/^["'\s]+|["'\s]+$/g, "")
    .replace(/\*\*|__|`/g, "")
    .slice(0, 240)
    .trim();
}
