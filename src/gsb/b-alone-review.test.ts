import { describe, expect, it } from "vitest";
import {
  B_ALONE_COUNTS,
  B_ALONE_REVIEW,
  bAloneReview,
  classify,
  formIndex,
  majority,
} from "./b-alone-review.js";
import { readText } from "./core.js";

// A tiny data/greek table: ref n pre word post lemma strong morph flags
const GREEK = [
  "ref\tn\tpre\tword\tpost\tlemma\tstrong\tmorph\tflags",
  "gen.1.1\t1\t\tλόγος\t\tλόγος\t\t\t",
  "gen.1.1\t2\t\tλόγου\t\tλόγος\t\t\t",
  "gen.1.1\t3\t\tοἶκος\t\tοἶκος\t\t\t",
  "gen.1.1\t4\t\tλόγον\t\tλόγος\t\t\t",
  "gen.1.1\t5\t\tλόγων\t\tλόγος\t\t\t",
  "gen.1.2\t1\t\tλόγος\t\tλόγος\t\t\t",
  "gen.1.2\t2\t\tλόγκος\t\t\t\t\t",
  "gen.1.2\t3\t\tαὐτῷ\t\tαὐτός\t\t\t",
  "gen.1.2\t4\t\tαὐτῶν\t\tαὐτός\t\t\t",
].join("\n");
const forms = formIndex([GREEK]);
const c = (b: string, against: string, before = "", after = "") =>
  classify(b, against, { before, after }, forms);

describe("the others' reading (#222 rule 5)", () => {
  it("is the reading with the most witnesses", () => {
    expect(majority("om A 𝐷 | τα παιδαρια F")).toEqual({
      op: "om",
      reading: "",
      text: "om A 𝐷",
    });
    expect(majority("ορφανω κ. πτωχω A R T | πτωχον ℵ*")).toEqual({
      op: "",
      reading: "ορφανω κ. πτωχω",
      text: "ορφανω κ. πτωχω A R T",
    });
    expect(majority("+ εγνως A Γ").op).toBe("+");
    expect(majority("pr τους Λευιτας A* ᵛⁱᵈ F").reading).toBe("τους Λευιτας");
  });
});

describe("classify a B-alone reading (#222 rule 5)", () => {
  it("calls a spelling-only difference a slip", () => {
    expect(c("ἀπελεύσεσθε", "απελευσεσθαι ℵ A")[0]).toBe("slip");
    expect(c("εἵν,", "ιν A F")[0]).toBe("slip");
    expect(c("εἶπεν", "ειπε A F")[1]).toBe("spelling only: a movable ν or an elided vowel");
    expect(c("ἀλλὰ", "αλλ ℵ A")[0]).toBe("slip");
    // a final ν that is grammar is not spelling
    expect(c("αὐτῷ", "αυτων A F")[0]).toBe("undecidable");
  });
  it("calls a form found nowhere else in our LXX, beside an attested one, a slip", () => {
    expect(c("λόγκος", "λογος A F")).toEqual([
      "slip",
      "B's λόγκος occurs nowhere else in our LXX; the others' λογος does",
    ]);
  });
  it("calls a plus that repeats its neighbor dittography", () => {
    expect(c("λόγος", "om A F", "λόγος")[0]).toBe("slip");
    expect(c("λόγος", "om A F", "οἶκος")[0]).toBe("distinctive");
  });
  it("calls a minus whose words end like the word before it homoioteleuton", () => {
    expect(c("λόγου", "+ εν τω οικω του λογου A F")[0]).toBe("slip");
    expect(c("λόγου", "+ αυτου A F")[0]).toBe("distinctive");
    expect(c("λόγου", "pr εν τω οικω A F", "οἴκῳ")[0]).toBe("slip");
    expect(c("λόγου", "pr και A F", "οἶκος")[0]).toBe("distinctive");
    // homoioarcton: the omitted words begin like the word after them
    expect(c("λόγου", "+ οικου ετερου A F", "", "οἶκος")[0]).toBe("slip");
  });
  it("calls a change of word order distinctive", () => {
    expect(c("λόγος καὶ οἶκος", "οικος κ. λογος A F")[1]).toMatch(/word order/);
  });
  it("calls another lemma distinctive and another form of the same lemma undecidable", () => {
    expect(c("λόγος", "οικος A F")[0]).toBe("distinctive");
    expect(c("λόγος", "λογου A F")).toEqual([
      "undecidable",
      "same lemma λόγος, another form: grammar or sense",
    ]);
    // a vowel interchange between two forms our LXX has may be grammar
    expect(c("λόγον", "λογων A F")).toEqual([
      "undecidable",
      "spelling or grammar: λόγον and λογων are both forms in our LXX",
    ]);
  });
  it("leaves a proper name, an abbreviation and an unknown form undecidable", () => {
    expect(c("Μωσῆς", "Μωυσης A F")[0]).toBe("undecidable");
    expect(c("Πλειάδος,", "Πλιαδ. ℵ A")[0]).toBe("undecidable");
    expect(c("λόγος", "ρημα A F")[0]).toBe("undecidable");
  });
});

describe("the B-alone review (#222 rule 5)", () => {
  it("is committed", () => {
    const [review, counts] = bAloneReview(readText);
    expect(readText(B_ALONE_REVIEW)).toBe(review);
    expect(readText(B_ALONE_COUNTS)).toBe(counts);
  }, 120_000);
});
