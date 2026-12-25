import { oversText } from "./cricket.js";

export interface WicketPushFacts {
  batsman: string;
  wicketType: string | null;
  bowler: string;
  battingTeam: string;
  teamRuns: number;
  teamWickets: number;
  legalBalls: number;
  target: number | null;
}

export interface WicketPushPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
}

export function wicketPushPayload(facts: WicketPushFacts): WicketPushPayload {
  const dismissal = facts.wicketType ?? "out";
  const score = `${facts.battingTeam} ${facts.teamRuns}/${facts.teamWickets} after ${oversText(facts.legalBalls)} overs`;
  const chase =
    facts.target !== null && facts.teamRuns < facts.target
      ? `, ${facts.target - facts.teamRuns} runs behind the target`
      : "";
  return {
    title: `Wicket! ${facts.batsman} ${dismissal}`,
    body: `${score}${chase}`,
    tag: "krikbuzz-wicket",
    url: "/",
  };
}
