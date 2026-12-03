import { describe, expect, it } from "vitest";
import { basisGaps, compareReadings, scoreSeeds, seedErrors } from "./swete-audit.js";
import { collate, pageTokens, parsePage } from "./swete.js";

const page = (text: string) => parsePage(`# s leaf 0040\n${text}\n`);

describe("compareReadings", () => {
  it("lists where a blind reading differs, by page line, ignoring markers", () => {
    const p = page("{C1}{1}ἐν ἀρχῇ ἐποίησεν\nὁ θεὸς τὸν οὐρανόν.");
    expect(compareReadings(p, page("ἐν ἀρχῇ ἐποίησεν\nὁ θεὸς τὸν οὐρανόν."))).toEqual([]);
    expect(compareReadings(p, page("ἐν ἀρχῇ ἐποίησεν\nὅ θεὸς οὐρανόν,"))).toEqual([
      [2, "ὁ", "ὅ"],
      [2, "τὸν οὐρανόν.", "οὐρανόν,"],
    ]);
  });
  it("takes a typed apostrophe for the elision mark (Job leaf 619)", () => {
    expect(compareReadings(page("ἐπ᾽ αὐτόν"), page("ἐπ’ αὐτόν"))).toEqual([]);
  });
});

describe("seedErrors and scoreSeeds", () => {
  const lines: [number, string][] = [
    [1, "{C1}{1}ἐν ἀρχῇ ἐποίησεν ὁ θεὸς τὸν οὐρανὸν καὶ τὴν γῆν."],
    [2, "{2}ἡ δὲ γῆ ἦν ἀόρατος καὶ ἀκατασκεύαστος, καὶ σκότος"],
    [3, "ἐπάνω τῆς ἀβύσσου, καὶ πνεῦμα θεοῦ ἐπεφέρετο ἐπάνω τοῦ"],
    [4, "ὕδατος. {3}καὶ εἶπεν ὁ θεός Γενηθήτω φῶς· καὶ ἐγένετο φῶς."],
  ];
  it("changes one word on as many lines as asked, keeps the markers, and is replayable", () => {
    const [out, key] = seedErrors(lines, 3, 42);
    expect(key).toHaveLength(3);
    expect(seedErrors(lines, 3, 42)).toEqual([out, key]);
    for (const [n, seeded, original] of key) {
      expect(seeded).not.toBe(original);
      expect(out[n - 1][1].replace(seeded, original)).toBe(lines[n - 1][1]);
    }
    expect(out.filter(([n]) => !key.some((k) => k[0] === n))).toEqual(
      lines.filter(([n]) => !key.some((k) => k[0] === n))
    );
    for (const [, t] of out) expect(t).toBe(t.normalize("NFC"));
  });

  it("scores the checker's findings against the key", () => {
    const key: [number, string, string][] = [
      [1, "ἑν", "ἐν"],
      [3, "πνεύμα", "πνεῦμα"],
    ];
    expect(
      scoreSeeds(key, [
        [1, "ἑν"],
        [4, "θεός"],
      ])
    ).toEqual({
      hits: [[1, "ἑν", "ἐν"]],
      missed: [[3, "πνεύμα", "πνεῦμα"]],
      other: [[4, "θεός"]],
    });
  });
  it("counts a seeded word named without its punctuation (Song leaf 537)", () => {
    const key: [number, string, string][] = [[8, "κνπρισμός,", "κυπρισμός,"]];
    expect(scoreSeeds(key, [[8, "κνπρισμός"]])).toMatchObject({ missed: [], other: [] });
    // the right letters on the wrong line are not a hit
    expect(scoreSeeds(key, [[9, "κνπρισμός"]]).missed).toEqual(key);
  });
});

describe("basisGaps", () => {
  const row = (a: string, chosen: string, basis: string) => [
    "gen",
    "s",
    "126",
    "4",
    a,
    a,
    chosen,
    chosen,
    basis,
  ];
  it("finds a basis that does not name the change (leaf 126, Ἀραβίᾳ)", () => {
    expect(
      basisGaps(row("Ἀραβίᾳ:", "Ἀραβίᾳ·", "image (3x): smooth breathing, as transcribed"))
    ).toEqual(["punctuation"]);
    expect(
      basisGaps(row("Ἀραβίᾳ:", "Ἀραβίᾳ·", "image (3x): smooth breathing; raised point"))
    ).toEqual([]);
    expect(basisGaps(row("ἣν", "ἦν", "image (3x): circumflex, not grave"))).toEqual(["breathing"]);
    expect(basisGaps(row("ἀρχή", "ἀρχῇ", "image (3x): circumflex and iota subscript"))).toEqual([]);
  });
  it("leaves alone rows it cannot judge", () => {
    expect(basisGaps(row("ουκ", "οὐκ", "class R7 (OCR lacks diacritics)"))).toEqual([]);
    expect(basisGaps(row("Και", "Τοῦ", "image (3x): word as printed"))).toEqual([]);
    expect(basisGaps(["gen", "s", "1", "2", "-", "-", "ὃ", "ὃ", "ambiguous: worn"])).toEqual([]);
  });
});

describe("H3 across a line break", () => {
  it("checks an oxytone at line end before a capital on the next line", () => {
    const toks = pageTokens(page("καὶ εἶπεν αὐτός\n{3}Γενηθήτω φῶς"));
    const o = toks.map((t) => [t[0], null, 0] as [string, null, number]);
    expect(collate(toks, o, o).map((r) => [r.c, r.line, r.hazards])).toEqual([
      ["αὐτός", 1, ["H3"]],
    ]);
  });
});
