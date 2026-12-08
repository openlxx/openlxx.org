import { describe, expect, it } from "vitest";
import {
  anthropicModel,
  checkReply,
  PER_HOUR,
  suggest,
  SuggestError,
  suggestionLimiter,
  suggestionPrompt,
  SYSTEM,
  type VerseContext,
} from "./ai-suggest.js";

const VERSE: VerseContext = {
  title: "Genesis 1:1",
  words: [
    { n: 1, word: "Ἐν", lemma: "ἐν", parse: "Preposition", gloss: "in" },
    { n: 2, word: "ἀρχῇ", lemma: "ἀρχή", gloss: "beginning" },
  ],
  literal: "In [the] beginning",
  versions: ["In the beginning"],
  around: [{ verse: "2", text: "And the earth was unseen." }],
  notes: ["**Quoted in the NT.** John 1:1."],
};

describe("checkReply", () => {
  it("takes one plain verse, with footnotes", () => {
    expect(checkReply("  In the beginning God made the heaven.\n")).toEqual({
      text: "In the beginning God made the heaven.",
    });
    expect(checkReply("[Moyses](Moses) spoke.")).toEqual({ text: "[Moyses](Moses) spoke." });
  });

  it.each([
    ["", "no verse"],
    ["Here is the verse:\n\nIn the beginning.", "more than one verse"],
    ['"In the beginning."', "quotation marks"],
    ["In the *beginning*.", "markup"],
    ["1. In the beginning.", "markup"],
    ["In the [beginning](a note", "footnote"],
    ["x".repeat(1300), "too long"],
  ])("refuses %j", (reply, why) => {
    const checked = checkReply(reply);
    expect("problem" in checked && checked.problem.toLowerCase()).toContain(why);
  });
});

describe("suggest", () => {
  it("asks with the rules and the verse's context, and returns the checked text", async () => {
    const asked: string[] = [];
    const text = await suggest(async (system, prompt) => {
      asked.push(system, prompt);
      return "In the beginning.";
    }, VERSE);
    expect(text).toBe("In the beginning.");
    expect(asked[0]).toBe(SYSTEM);
    for (const part of [
      "# Genesis 1:1",
      '2. ἀρχῇ; lemma ἀρχή; gloss "beginning"',
      "In [the] beginning",
      "v1: In the beginning",
      "2: And the earth was unseen.",
      "Quoted in the NT",
    ])
      expect(asked[1]).toContain(part);
    expect(suggestionPrompt({ ...VERSE, versions: [], notes: [] })).not.toContain(
      "versions so far"
    );
  });

  it("refuses a reply that is not a verse with a 502", async () => {
    const failed = await suggest(async () => "Sure! Here it is:\n\nIn the beginning.", VERSE).catch(
      (e: unknown) => e
    );
    expect(failed).toBeInstanceOf(SuggestError);
    expect((failed as SuggestError).status).toBe(502);
  });
});

describe("suggestionLimiter", () => {
  it(`allows ${PER_HOUR} an hour per member, then 429`, () => {
    let now = 0;
    const limit = suggestionLimiter(() => now);
    for (let i = 0; i < PER_HOUR; i++) limit(1);
    expect(() => limit(1)).toThrow(expect.objectContaining({ status: 429 }) as Error);
    limit(2);
    now = 60 * 60 * 1000;
    expect(() => limit(1)).not.toThrow();
  });
});

describe("anthropicModel", () => {
  it("is off without ANTHROPIC_API_KEY, and builds without calling anything with it", () => {
    expect(anthropicModel({})).toBeNull();
    expect(anthropicModel({ ANTHROPIC_API_KEY: "" })).toBeNull();
    expect(typeof anthropicModel({ ANTHROPIC_API_KEY: "sk-test" })).toBe("function");
  });
});
