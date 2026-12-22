import { describe, expect, it } from "vitest";
import { extractBatchLines, parseModerationVerdict, sanitizeLine } from "@krikbuzz/ai";
import { chatSchema, predictionSchema, signupSchema } from "@krikbuzz/shared";

describe("moderation verdict parsing", () => {
  it("accepts plain verdicts", () => {
    expect(parseModerationVerdict("SAFE")).toBe("SAFE");
    expect(parseModerationVerdict("abuse")).toBe("ABUSE");
    expect(parseModerationVerdict("ABUSE\n")).toBe("ABUSE");
  });

  it("detects verdicts embedded in longer responses", () => {
    expect(parseModerationVerdict("The message is SAFE overall")).toBe("SAFE");
    expect(parseModerationVerdict("class: ABUSE")).toBe("ABUSE");
  });

  it("returns unknown for garbage", () => {
    expect(parseModerationVerdict("cannot decide")).toBe("UNKNOWN");
    expect(parseModerationVerdict("")).toBe("UNKNOWN");
  });
});

describe("batch commentary parsing", () => {
  it("extracts seq and text pairs", () => {
    const lines = extractBatchLines('[{"seq":4,"text":"What a shot"},{"seq":5,"text":"Beaten!"}]');
    expect(lines).toEqual([
      { seq: 4, text: "What a shot" },
      { seq: 5, text: "Beaten!" },
    ]);
  });

  it("extracts a json array surrounded by prose", () => {
    const lines = extractBatchLines('Here you go: [{"seq":9,"text":"Six!"}] hope that helps');
    expect(lines).toEqual([{ seq: 9, text: "Six!" }]);
  });

  it("returns null for non-json", () => {
    expect(extractBatchLines("no json here")).toBeNull();
  });

  it("sanitises commentary lines", () => {
    expect(sanitizeLine('  "Six off the **top** edge" ')).toBe("Six off the top edge");
    expect(sanitizeLine("a".repeat(300)).length).toBe(240);
  });
});

describe("request schemas", () => {
  it("validates signup input and normalises email", () => {
    const result = signupSchema.parse({
      email: "  Fan@Example.COM ",
      password: "supersecret",
      name: "Test Fan",
    });
    expect(result.email).toBe("fan@example.com");
    expect(signupSchema.safeParse({ email: "nope", password: "short", name: "x" }).success).toBe(false);
    expect(
      signupSchema.safeParse({ email: "fan@example.com", password: "short", name: "Fan" }).success,
    ).toBe(false);
  });

  it("accepts only the three prediction buckets", () => {
    expect(predictionSchema.safeParse({ innings: 1, over: 4, bucket: "6-10" }).success).toBe(true);
    expect(predictionSchema.safeParse({ innings: 1, over: 4, bucket: "5-9" }).success).toBe(false);
    expect(predictionSchema.safeParse({ innings: 1, over: 4, bucket: "11+" }).success).toBe(true);
  });

  it("trims and strips control characters from chat text", () => {
    const result = chatSchema.parse({ text: "  great \u0007 over! " });
    expect(result.text).toBe("great over!");
    expect(chatSchema.safeParse({ text: "" }).success).toBe(false);
    expect(chatSchema.safeParse({ text: "x".repeat(301) }).success).toBe(false);
  });
});
