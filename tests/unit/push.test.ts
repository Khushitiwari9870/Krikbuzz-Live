import { describe, expect, it } from "vitest";
import { wicketPushPayload } from "@krikbuzz/shared";

describe("wicket push payload", () => {
  it("builds a dismissal notification from ball facts", () => {
    const payload = wicketPushPayload({
      batsman: "Rohan Deshmukh",
      wicketType: "bowled",
      bowler: "Kabir Nair",
      battingTeam: "Royal Strikers",
      teamRuns: 94,
      teamWickets: 3,
      legalBalls: 74,
      target: null,
    });
    expect(payload.title).toBe("Wicket! Rohan Deshmukh bowled");
    expect(payload.body).toBe("Royal Strikers 94/3 after 12.2 overs");
    expect(payload.tag).toBe("krikbuzz-wicket");
    expect(payload.url).toBe("/");
  });

  it("uses a plain dismissal word when the wicket type is missing", () => {
    const payload = wicketPushPayload({
      batsman: "Kunal Verma",
      wicketType: null,
      bowler: "Kabir Nair",
      battingTeam: "Royal Strikers",
      teamRuns: 12,
      teamWickets: 1,
      legalBalls: 7,
      target: null,
    });
    expect(payload.title).toBe("Wicket! Kunal Verma out");
    expect(payload.body).toContain("12/1 after 1.1 overs");
  });

  it("adds the chase context during the second innings", () => {
    const payload = wicketPushPayload({
      batsman: "Arjun Nair",
      wicketType: "caught",
      bowler: "Dev Patel",
      battingTeam: "Thunder Titans",
      teamRuns: 85,
      teamWickets: 6,
      legalBalls: 102,
      target: 132,
    });
    expect(payload.body).toContain("47 runs behind the target");
  });

  it("omits the chase context once the target is reached", () => {
    const payload = wicketPushPayload({
      batsman: "Arjun Nair",
      wicketType: "run out",
      bowler: "Dev Patel",
      battingTeam: "Thunder Titans",
      teamRuns: 132,
      teamWickets: 8,
      legalBalls: 117,
      target: 132,
    });
    expect(payload.body).not.toContain("behind the target");
  });

  it("never leaks numbers that are not in the facts", () => {
    const payload = wicketPushPayload({
      batsman: "A. Batter",
      wicketType: "lbw",
      bowler: "B. Bowler",
      battingTeam: "Team One",
      teamRuns: 20,
      teamWickets: 2,
      legalBalls: 30,
      target: null,
    });
    expect(payload.body).toBe("Team One 20/2 after 5.0 overs");
  });
});
