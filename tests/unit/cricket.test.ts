import { describe, expect, it } from "vitest";
import {
  ballLabel,
  bucketOf,
  bucketPoints,
  legalBallsFromOversText,
  oversText,
  runRate,
  shortEventLabel,
  statusForPoints,
  toBallEvent,
} from "@krikbuzz/shared";

describe("cricket scoring engine", () => {
  it("formats overs from legal balls", () => {
    expect(oversText(0)).toBe("0.0");
    expect(oversText(5)).toBe("0.5");
    expect(oversText(6)).toBe("1.0");
    expect(oversText(73)).toBe("12.1");
    expect(oversText(120)).toBe("20.0");
  });

  it("parses overs text back into legal balls", () => {
    expect(legalBallsFromOversText("12.1")).toBe(73);
    expect(legalBallsFromOversText("20.0")).toBe(120);
  });

  it("computes run rate from legal balls only", () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(60, 60)).toBe(6);
    expect(runRate(100, 80)).toBe(7.5);
    expect(runRate(33, 30)).toBe(6.6);
  });

  it("maps run totals into prediction buckets", () => {
    expect(bucketOf(0)).toBe("0-5");
    expect(bucketOf(5)).toBe("0-5");
    expect(bucketOf(6)).toBe("6-10");
    expect(bucketOf(10)).toBe("6-10");
    expect(bucketOf(11)).toBe("11+");
    expect(bucketOf(28)).toBe("11+");
  });

  it("scores predictions with exact and adjacent points", () => {
    expect(bucketPoints("0-5", "0-5")).toBe(10);
    expect(bucketPoints("6-10", "6-10")).toBe(10);
    expect(bucketPoints("11+", "11+")).toBe(10);
    expect(bucketPoints("0-5", "6-10")).toBe(3);
    expect(bucketPoints("6-10", "11+")).toBe(3);
    expect(bucketPoints("6-10", "0-5")).toBe(3);
    expect(bucketPoints("0-5", "11+")).toBe(0);
    expect(bucketPoints("11+", "0-5")).toBe(0);
  });

  it("derives prediction status from points", () => {
    expect(statusForPoints(10)).toBe("EXACT");
    expect(statusForPoints(3)).toBe("ADJACENT");
    expect(statusForPoints(0)).toBe("MISSED");
  });

  it("labels balls by over and pending legal count", () => {
    expect(ballLabel(1, 0, true)).toBe("1.1");
    expect(ballLabel(12, 3, true)).toBe("12.4");
    expect(ballLabel(12, 3, false)).toBe("12.4");
  });

  it("shortens events for score chips", () => {
    expect(shortEventLabel("DOT")).toBe("•");
    expect(shortEventLabel("SIX")).toBe("6");
    expect(shortEventLabel("WICKET")).toBe("W");
    expect(shortEventLabel("WIDE")).toBe("wd");
  });

  it("serialises a ball row into a live event", () => {
    const event = toBallEvent({
      matchId: "demo",
      seq: 7,
      cycle: 1,
      inningsNumber: 1,
      overNumber: 2,
      ballLabel: "2.1",
      event: "FOUR",
      runsBat: 4,
      runsExtra: 0,
      extrasType: null,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      batsman: "Aarav Kapoor",
      nonStriker: "Rohan Deshmukh",
      bowler: "Dhruv Shetty",
      teamRuns: 12,
      teamWickets: 0,
      legalBalls: 7,
      overRuns: 4,
      overComplete: false,
      inningsComplete: false,
      battingTeam: "Royal Strikers",
      bowlingTeam: "Thunder Titans",
      target: null,
      createdAt: new Date("2026-12-21T10:00:00.000Z"),
    });
    if (event.type !== "ball") throw new Error("expected ball event");
    expect(event.seq).toBe(7);
    expect(event.over).toBe(2);
    expect(event.event).toBe("FOUR");
    expect(event.teamRuns).toBe(12);
    expect(event.createdAt).toBe("2026-12-21T10:00:00.000Z");
  });
});
