// Holmes–Parsons notes (#220): parsing, matching to our text, and the
// committed rows.

import { describe, expect, it } from "vitest";
import {
  hpRows,
  joinNotesFiles,
  kindOf,
  locate,
  main,
  sameVerse,
  sixtineRefs,
  matchBySpelling,
  NOTES_HEADER,
  parseNotes,
  readFlags,
} from "./holmes-parsons.js";

const file = (...lines: string[]) => [`# leaf`, NOTES_HEADER, ...lines].join("\n") + "\n";

describe("parseNotes", () => {
  it("reads note lines, marks optional", () => {
    expect(
      parseNotes(file("1:1\tλιμὸς\t\tλοιμος\t75, Cat. Nic.\tsic", "1:1\tἀνὴρ\tom\t\t53"))
    ).toEqual([
      {
        ref: "1:1",
        lemma: "λιμὸς",
        op: "",
        reading: "λοιμος",
        witnesses: ["75", "Cat. Nic."],
        marks: "sic",
      },
      { ref: "1:1", lemma: "ἀνὴρ", op: "om", reading: "", witnesses: ["53"], marks: "" },
    ]);
  });
  it("refuses versions, Latin Fathers, editions and the Three (rule 21)", () => {
    for (const w of [
      "Arm. 1.",
      "Georg.",
      "Slav.",
      "Ambr.",
      "Compl.",
      "Alex.",
      "Ald.",
      "α′",
      "Sym.",
      "Theod.",
    ])
      expect(() => parseNotes(file(`1:1\tλιμὸς\t\tλοιμος\t75, ${w}`))).toThrow(
        /not a Greek manuscript/
      );
  });
  it("takes Esther's two texts of 93 and 108 as 93a, 93b, 108a, 108b", () => {
    expect(parseNotes(file("1:1\tλιμὸς\t\tλοιμος\t93a, 108b"))[0]?.witnesses).toEqual([
      "93a",
      "108b",
    ]);
    expect(() => parseNotes(file("1:1\tλιμὸς\t\tλοιμος\t93c"))).toThrow(/not a Greek manuscript/);
  });
  it("refuses a malformed line", () => {
    expect(() => parseNotes(file("1:1\tλιμὸς\tadd\tλοιμος\t75"))).toThrow(/op add/);
    expect(() => parseNotes(file("i\tλιμὸς\t\tλοιμος\t75"))).toThrow(/c:v/);
  });
});

// The owner's ruling of 2026-12-25 (#220): a reading the edition's appendix
// credits to an interpreter keeps its row, with the status `interpreter`.
describe("flagged readings (interpreters.tsv)", () => {
  const rowsWith = (...flags: string[]) =>
    hpRows(
      "ruth",
      [{ leaf: 279, text: file("1:1\tλόγος\t+\tμου\t58, 63", "1:1\tδύο\tom\tδυο\t58") }],
      new Map([["1:1", ["λόγος"]]]),
      parseNotes([NOTES_HEADER, ...flags].join("\n"))
    ).rows.map((r) => [r[9], r[12], r[14]]);
  it("marks the named witnesses of the reading and no other", () => {
    expect(rowsWith("1:1\tλόγος\t+\tμου\t63")).toEqual([
      ["58", "μου", "ok"],
      ["63", "μου", "interpreter"],
      ["58", "δυο", "unmatched"],
    ]);
  });
  it("fails on an entry that matches no row", () => {
    for (const stale of [
      "1:1\tλόγος\t+\tμου\t63, 75", // 75 does not have it
      "1:1\tλόγος\t\tμου\t63", // another op
      "1:1\tλόγος\t+\tσου\t63",
      "1:2\tλόγος\t+\tμου\t63",
    ])
      expect(() => rowsWith(stale)).toThrow(/interpreters\.tsv.*matches no row/u);
  });
  it("reads one book's entries, and refuses a book with no notes", () => {
    const text = "book\tref\tlemma\top\treading\twitnesses\nruth\t1:1\tλόγος\t+\tμου\t63\n";
    expect(readFlags("ruth", text)).toMatchObject([{ ref: "1:1", op: "+", witnesses: ["63"] }]);
    expect(readFlags("gen", text)).toEqual([]);
    expect(() => readFlags("gen", text.replace("ruth", "ruht"))).toThrow(/no notes for ruht/u);
  });
});

describe("joinNotesFiles", () => {
  it("orders leaves and joins a page the cited copy lacks to the leaf before it", () => {
    const f = (ref: string) => file(`${ref}\tλιμὸς\t\tλοιμος\t75`);
    const joined = joinNotesFiles([
      { name: "v3-0096.tsv", text: f("4:1") },
      { name: "v3-0095-b15.tsv", text: f("3:15") },
      { name: "v3-0095.tsv", text: f("3:12") },
      { name: "v3-0095-b14.tsv", text: f("3:13") },
      { name: "README.md", text: "" },
    ]);
    expect(joined.map((j) => j.leaf)).toEqual([95, 96]);
    expect(parseNotes(joined[0].text).map((n) => n.ref)).toEqual(["3:12", "3:13", "3:15"]);
  });
});

describe("matching", () => {
  const words = ["καὶ", "ἐπορεύθη", "ἀνὴρ", "ἀπὸ", "Βαιθλέεμ", "τῆς", "Ἰούδα"];
  it("matches a Sixtine spelling to our word, never a short word to another", () => {
    expect(matchBySpelling("Βηθλεὲμ", words)).toEqual([5, 5]);
    expect(matchBySpelling("ἀπὸ Βηθλεὲμ", words)).toEqual([4, 5]);
    expect(matchBySpelling("δύο", words)).toBeNull();
  });
  it("reckons the kind against our words", () => {
    expect(kindOf("", "Βαιθλεεμ", "Βαιθλέεμ")).toBe("agrees");
    expect(kindOf("", "Βιθλεεμ", "Βαιθλέεμ")).toBe("substitution");
    expect(kindOf("", "Ιουδα της", "τῆς Ἰούδα")).toBe("transposition");
    expect(kindOf("om", "της", "τῆς")).toBe("omission");
    expect(kindOf("pr", "της", "Ἰούδα")).toBe("addition");
  });
  it("writes a row per witness, a note's readings sharing line and note, and reports what is not our text", () => {
    const { rows, mismatches } = hpRows(
      "ruth",
      [
        {
          leaf: 279,
          text: file(
            "1:1\tΒηθλεὲμ\t\tΒαιθλεεμ\tII",
            "1:1\tΒηθλεὲμ\t\tΒιθλεεμ\t58, 63",
            "1:1\tδύο\tom\tδυο\tII"
          ),
        },
      ],
      new Map([["1:1", words]])
    );
    expect(rows.map((r) => [r[3], r[4], r[7], r[9], r[10], r[14]])).toEqual([
      ["1", "1", "5", "II", "agrees", "ok"],
      ["1", "1", "5", "58", "substitution", "ok"],
      ["1", "1", "5", "63", "substitution", "ok"],
      ["1", "2", "", "II", "omission", "unmatched"],
    ]);
    expect(mismatches.map((m) => [m.lemma, m.status])).toEqual([
      ["Βηθλεὲμ", "spelling"],
      ["δύο", "unmatched"],
    ]);
  });
});

describe("2 Esdras", () => {
  it("refuses an Ezra chapter on a Nehemiah leaf and a Nehemiah chapter on an Ezra leaf", () => {
    const verses = new Map([
      ["1:1", ["λόγοι"]],
      ["11:1", ["λόγοι"]],
    ]);
    const at = (leaf: number, ref: string) =>
      hpRows("2esd", [{ leaf, text: file(`${ref}\tλόγοι\t\tλογος\t19`) }], verses);
    expect(() => at(19, "1:1")).not.toThrow();
    expect(() => at(49, "11:1")).not.toThrow();
    expect(() => at(49, "1:1")).toThrow(/Nehemiah/);
    expect(() => at(19, "11:1")).toThrow(/Ezra/);
    expect(() => at(1, "1:1")).not.toThrow();
    expect(() => at(117, "1:1")).not.toThrow();
    expect(() => at(361, "11:1")).not.toThrow();
  });
});

describe("locate", () => {
  const verses = new Map([
    ["2:9", ["ὅτι", "οὐκ", "ἐν", "ἰσχύι"]],
    ["2:10a", ["Κύριος", "ἀσθενῆ", "ποιήσει"]],
    ["2:10b", ["Κύριος", "ἀνέβη", "εἰς", "οὐρανοὺς"]],
    ["2:11", ["καὶ", "κατέλιπον"]],
  ]);
  it("looks at the next verse's edge, unless the verse is mapped to itself", () => {
    expect(locate("ἰσχύι", "2:10", verses)).toEqual({ ref: "2:9", span: [4, 4] });
    expect(locate("ἰσχύι", "2:10", verses, ["2:10"])).toEqual({ fail: "unmatched" });
  });
  it("finds the Sixtine's verse in our lettered parts (1 Kgdms 2:10a, 2:10b)", () => {
    expect(locate("ἀνέβη", "2:10", verses)).toEqual({ ref: "2:10b", span: [2, 2] });
    expect(locate("Κύριος", "2:10", verses)).toEqual({ fail: "ambiguous" });
  });
  it("finds a Sixtine verse in our joined verses and our other numbering (3 Kgdms)", () => {
    expect(sameVerse("6:17-19", "6:18")).toBe(true);
    expect(sameVerse("6:17-19", "6:20")).toBe(false);
    expect(sixtineRefs("3kgdms", "20:3")).toEqual(["21:3"]);
    expect(sixtineRefs("3kgdms", "3:1")?.[0]).toBe("2:35a");
    expect(sixtineRefs("1kgdms", "20:3")).toBeUndefined();
    expect(sixtineRefs("1macc", "9:13")).toEqual(["9:12", "9:13"]);
    expect(sixtineRefs("1chr", "4:37")).toEqual(["4:36", "4:37"]);
    expect(sixtineRefs("1chr", "6:46")).toEqual(["6:45", "6:46"]);
    expect(sixtineRefs("1chr", "27:4")).toBeUndefined();
    expect(sixtineRefs("lev", "8:11")).toEqual(["8:11", "8:10b"]);
    expect(sixtineRefs("lev", "2:9")).toBeUndefined();
    expect(sixtineRefs("lev", "1:11")).toBeUndefined();
    expect(sixtineRefs("lev", "6:31")).toEqual(["7:1"]);
    expect(sixtineRefs("lev", "6:40")).toEqual(["7:10"]);
    expect(sixtineRefs("lev", "7:1")).toEqual(["7:11"]);
    expect(sixtineRefs("lev", "7:28")).toEqual(["7:38"]);
    expect(sixtineRefs("lev", "6:30")).toBeUndefined();
    expect(sixtineRefs("lev", "8:1")).toBeUndefined();
    expect(sixtineRefs("ezek", "2:1")).toEqual(["1:28", "2:1"]);
    expect(sixtineRefs("ezek", "7:5")).toEqual(["7:10"]);
    expect(sixtineRefs("ezek", "7:3")).toBeUndefined();
    expect(sixtineRefs("ezek", "12:1")).toEqual(["12:1", "12:2"]);
    expect(sixtineRefs("ezek", "27:18")).toEqual(["27:18", "27:19"]);
    expect(sixtineRefs("ezek", "46:2")).toEqual(["46:2", "46:3"]);
    expect(sixtineRefs("ezek", "32:19")).toEqual(["32:20", "32:21"]);
    expect(sixtineRefs("ezek", "32:20")).toEqual(["32:21"]);
    expect(sixtineRefs("ezek", "32:23")).toEqual(["32:22", "32:23"]);
    expect(sixtineRefs("ezek", "33:27")).toEqual(["33:25", "33:27"]);
    expect(sixtineRefs("ezek", "40:30")).toEqual(["40:29"]);
    expect(sixtineRefs("ezek", "40:31")).toBeUndefined();
    expect(sixtineRefs("deut", "2:24")).toEqual(["2:24", "2:25"]);
    expect(sixtineRefs("deut", "14:13")).toEqual(["14:13"]);
    expect(sixtineRefs("deut", "14:14")).toEqual(["14:15"]);
    expect(sixtineRefs("deut", "14:28")).toEqual(["14:29"]);
    expect(sixtineRefs("deut", "24:1")).toEqual(["23:25"]);
    expect(sixtineRefs("deut", "24:2")).toEqual(["23:24"]);
    expect(sixtineRefs("deut", "24:3")).toEqual(["24:1"]);
    expect(sixtineRefs("deut", "24:24")).toEqual(["24:22"]);
    expect(sixtineRefs("deut", "25:3")).toEqual(["25:2", "25:3"]);
    expect(sixtineRefs("deut", "32:1")).toEqual(["31:30", "32:1"]);
    expect(sixtineRefs("deut", "32:2")).toEqual(["32:2"]);
    expect(sixtineRefs("gen", "2:24")).toEqual(["2:24"]);
    expect(sixtineRefs("gen", "3:1")).toEqual(["2:25"]);
    expect(sixtineRefs("gen", "3:25")).toEqual(["3:24"]);
    expect(sixtineRefs("gen", "4:1")).toEqual(["4:1"]);
    expect(sixtineRefs("gen", "6:1")).toEqual(["5:32"]);
    expect(sixtineRefs("gen", "6:23")).toEqual(["6:22"]);
    expect(sixtineRefs("gen", "22:3")).toEqual(["22:3", "22:4"]);
    expect(sixtineRefs("gen", "31:48")).toEqual(["31:51", "31:52a", "31:48b"]);
    expect(sixtineRefs("gen", "31:51")).toEqual([]);
    expect(sixtineRefs("gen", "35:16")).toEqual(["35:21", "35:16"]);
    expect(sixtineRefs("gen", "36:44")).toEqual(["37:1", "37:2"]);
    expect(sixtineRefs("gen", "37:35")).toEqual(["37:36"]);
    expect(sixtineRefs("gen", "37:36")).toEqual(["37:36"]);
    expect(sixtineRefs("gen", "47:4")).toEqual(["47:4", "47:5", "47:6"]);
    expect(sixtineRefs("exod", "19:18")).toEqual(["19:18"]);
    expect(sixtineRefs("exod", "20:12")).toEqual(["20:12"]);
    expect(sixtineRefs("exod", "20:13")).toEqual(["20:14"]);
    expect(sixtineRefs("exod", "20:15")).toEqual(["20:13"]);
    expect(sixtineRefs("exod", "25:25")).toEqual(["25:26", "25:27"]);
    expect(sixtineRefs("exod", "25:34")).toEqual(["25:35", "25:34b"]);
    expect(sixtineRefs("exod", "28:24")).toEqual(["28:24"]);
    expect(sixtineRefs("exod", "28:27")).toEqual(["28:31"]);
    expect(sixtineRefs("exod", "35:19")).toEqual(["35:19", "35:15"]);
    expect(sixtineRefs("exod", "31:3")).toEqual(["31:3", "31:4"]);
    expect(sixtineRefs("exod", "35:23")).toEqual(["35:22", "35:23"]);
    expect(sixtineRefs("exod", "36:22")).toEqual(["39:15"]);
    expect(sixtineRefs("exod", "36:37")).toEqual(["39:29"]);
    expect(sixtineRefs("exod", "37:4")).toEqual(["36:36a"]);
    expect(sixtineRefs("exod", "38:9")).toEqual(["37:10"]);
    expect(sixtineRefs("exod", "38:24")).toEqual(["38:4", "38:5-6", "38:7"]);
    expect(sixtineRefs("exod", "39:21")).toEqual(["39:40a", "39:34", "39:40b"]);
    expect(sixtineRefs("exod", "40:9")).toEqual(["40:10"]);
    expect(sixtineRefs("exod", "40:25")).toEqual(["40:27"]);
    expect(sixtineRefs("exod", "40:32")).toEqual(["40:38"]);
    expect(sixtineRefs("num", "1:23")).toBeUndefined();
    expect(sixtineRefs("num", "1:24")).toEqual(["1:26"]);
    expect(sixtineRefs("num", "1:36")).toEqual(["1:24"]);
    expect(sixtineRefs("num", "2:31")).toEqual(["2:31"]);
    expect(sixtineRefs("num", "22:32")).toEqual(["22:32", "22:33"]);
    expect(sixtineRefs("num", "10:36")).toEqual(["10:34"]);
    expect(sixtineRefs("num", "13:34")).toEqual(["13:33"]);
    expect(sixtineRefs("num", "26:24")).toEqual(["26:15"]);
    expect(sixtineRefs("num", "26:31")).toEqual(["26:47"]);
    expect(sixtineRefs("num", "26:47")).toEqual(["26:43"]);
    expect(sixtineRefs("num", "26:48")).toBeUndefined();
    expect(sixtineRefs("num", "30:17")).toEqual(["30:16"]);
    expect(sixtineRefs("jer", "25:13")).toBeUndefined();
    expect(sixtineRefs("jer", "25:35")).toEqual(["49:35"]);
    expect(sixtineRefs("jer", "29:7")).toEqual(["47:7", "49:7"]);
    expect(sixtineRefs("jer", "38:31")).toEqual(["31:31"]);
    expect(sixtineRefs("jer", "51:31")).toEqual(["45:1"]);
    expect(sixtineRefs("jer", "52:1")).toBeUndefined();
    expect(sixtineRefs("isa", "3:21")).toEqual(["3:20", "3:21", "3:22", "3:23"]);
    expect(sixtineRefs("isa", "45:26")).toEqual(["45:25"]);
    expect(sixtineRefs("isa", "45:23")).toBeUndefined();
    expect(sixtineRefs("josh", "5:16")).toEqual(["5:15"]);
    expect(sixtineRefs("josh", "6:6")).toEqual(["6:6", "6:7"]);
    expect(sixtineRefs("josh", "6:7")).toEqual(["6:8"]);
    expect(sixtineRefs("josh", "6:23")).toEqual(["6:23"]);
    expect(sixtineRefs("josh", "15:60")).toEqual(["15:59a", "15:60"]);
    expect(sixtineRefs("josh", "21:38")).toEqual(["21:40"]);
    expect(sixtineRefs("josh", "21:41")).toEqual(["21:43"]);
    expect(sixtineRefs("josh", "24:4")).toEqual(["24:3", "24:4"]);
    expect(sixtineRefs("josh", "8:30")).toBeUndefined();
    expect(sixtineRefs("1macc", "14:27")).toEqual(["14:26", "14:27"]);
    expect(sixtineRefs("1macc", "14:28")).toBeUndefined();
    expect(sixtineRefs("2chr", "4:22")).toEqual(["4:22", "5:1"]);
    expect(sixtineRefs("2chr", "11:22")).toEqual(["11:22", "11:23"]);
    expect(sixtineRefs("2chr", "28:3")).toEqual(["28:2", "28:3"]);
    expect(sixtineRefs("2chr", "33:19")).toEqual(["33:18", "33:19"]);
    expect(sixtineRefs("2chr", "35:19")).toBeUndefined();
    expect(sixtineRefs("lam", "4:17")).toEqual(["4:17", "4:18"]);
    expect(sixtineRefs("lam", "4:18")).toEqual(["4:18", "4:19"]);
    expect(sixtineRefs("lam", "4:19")).toBeUndefined();
    expect(sixtineRefs("jdt", "6:3")).toEqual(["6:2", "6:3"]);
    expect(sixtineRefs("jdt", "4:11")).toEqual(["4:11", "4:12"]);
    expect(sixtineRefs("jdt", "9:7")).toEqual(["9:7", "9:8"]);
    expect(sixtineRefs("jdt", "16:1")).toEqual(["15:14"]);
    expect(sixtineRefs("jdt", "16:7")).toEqual(["16:6"]);
    expect(sixtineRefs("jdt", "16:8")).toEqual(["16:7", "16:8"]);
    expect(sixtineRefs("jdt", "16:9")).toBeUndefined();
    expect(sixtineRefs("1esd", "1:6")).toEqual(["1:5", "1:6"]);
    expect(sixtineRefs("1esd", "1:7")).toEqual(["1:7", "1:8"]);
    expect(sixtineRefs("1esd", "1:17")).toEqual(["1:17", "1:18"]);
    expect(sixtineRefs("1esd", "1:18")).toBeUndefined();
    expect(sixtineRefs("1esd", "1:53")).toEqual(["1:53", "1:54"]);
    expect(sixtineRefs("1esd", "2:17")).toEqual(["2:16", "2:17"]);
    expect(sixtineRefs("1esd", "2:30")).toEqual(["2:30", "2:31"]);
    expect(sixtineRefs("1esd", "4:14")).toEqual(["4:14", "4:15"]);
    expect(sixtineRefs("1esd", "5:22")).toEqual(["5:22", "5:23"]);
    expect(sixtineRefs("1esd", "5:27")).toEqual(["5:28"]);
    expect(sixtineRefs("1esd", "5:24")).toBeUndefined();
    expect(sixtineRefs("1esd", "5:29")).toEqual(["5:30"]);
    expect(sixtineRefs("1esd", "5:30")).toEqual(["5:30"]);
    expect(sixtineRefs("1esd", "5:31")).toBeUndefined();
    expect(sixtineRefs("1esd", "5:38")).toEqual(["5:38", "5:39"]);
    expect(sixtineRefs("1esd", "6:9")).toEqual(["6:8", "6:9"]);
    expect(
      [..."7:11 8:7 8:16 8:20 8:23 8:40".split(" ")].map((r) => sixtineRefs("1esd", r))
    ).toEqual([["7:10", "7:11"], ["8:8"], ["8:17,20"], ["8:21", "8:22"], ["8:26"], ["8:42"]]);
    expect([..."44 48 74 82 92".split(" ")].map((v) => sixtineRefs("1esd", `8:${v}`))).toEqual([
      ["8:45"],
      ["8:48", "8:49"],
      ["8:74", "8:75"],
      ["8:83", "8:84"],
      ["8:93", "8:94"],
    ]);
    expect(sixtineRefs("1esd", "8:95")).toEqual(["8:95", "8:96"]);
    expect(sixtineRefs("1esd", "8:96")).toEqual(["8:97"]);
    expect(sixtineRefs("1esd", "9:12")).toEqual(["9:12", "9:13"]);
    expect(
      [..."38 39 41 42 43 93 94".split(" ")].map((v) => sixtineRefs("1esd", `8:${v}`))
    ).toEqual([["8:41"], ["8:42"], ["8:43"], ["8:44"], ["8:45"], ["8:94"], ["8:95"]]);
    expect(sixtineRefs("1esd", "9:48")).toEqual(["9:48", "9:49"]);
    expect(sixtineRefs("1esd", "9:49")).toEqual(["9:50"]);
    expect(sixtineRefs("1esd", "9:54")).toEqual(["9:55"]);
    expect(sixtineRefs("1esd", "9:55")).toBeUndefined();
    expect(sixtineRefs("2esd", "1:9")).toEqual(["1:9", "1:10"]);
    expect(sixtineRefs("2esd", "1:10")).toBeUndefined();
    expect(sixtineRefs("2esd", "18:1")).toEqual(["17:73", "18:1"]);
    expect(sixtineRefs("2esd", "4:22")).toEqual(["4:21", "4:22"]);
    expect(sixtineRefs("2esd", "14:4")).toEqual(["14:4", "14:5"]);
    expect(sixtineRefs("2esd", "14:5")).toEqual(["14:6"]);
    expect(sixtineRefs("2esd", "17:72")).toEqual(["17:71", "17:72"]);
    expect(sixtineRefs("2esd", "19:24")).toEqual(["19:23", "19:24"]);
    expect(sixtineRefs("2esd", "21:27")).toEqual(["21:27", "21:30"]);
    expect(sixtineRefs("2macc", "1:20")).toEqual(["1:20", "1:21"]);
    expect(sixtineRefs("2macc", "1:21")).toBeUndefined();
    expect(sixtineRefs("2macc", "4:27")).toEqual(["4:27", "4:28"]);
    expect(sixtineRefs("2macc", "6:19")).toEqual(["6:19", "6:20"]);
    expect(sixtineRefs("2macc", "13:7")).toEqual(["13:7", "13:8"]);
    expect(sixtineRefs("2macc", "13:10")).toEqual(["13:10", "13:11"]);
    expect(sixtineRefs("2macc", "13:22")).toEqual(["13:22", "13:23"]);
    expect(sixtineRefs("prov", "24:22")).toEqual([
      "24:22",
      "24:22a",
      "24:22b",
      "24:22c",
      "24:22d",
      "24:22e",
      "30:1",
    ]);
    expect(sixtineRefs("prov", "7:2")).toEqual(["7:1a", "7:2"]);
    expect(sixtineRefs("prov", "8:32")).toEqual(["8:32", "8:34"]);
    expect(sixtineRefs("prov", "11:10")).toEqual(["11:10", "11:11"]);
    expect(sixtineRefs("prov", "15:29")).toEqual(["15:29", "16:8", "16:9"]);
    expect(sixtineRefs("prov", "16:27")).toEqual(["16:26", "16:27"]);
    expect(sixtineRefs("prov", "17:16")).toEqual(["17:16", "17:19a", "17:20a"]);
    expect(sixtineRefs("prov", "17:19")).toEqual(["17:19b"]);
    expect(sixtineRefs("prov", "23:7")).toEqual(["23:7", "23:8"]);
    expect(sixtineRefs("prov", "23:30")).toEqual(["23:30", "23:31"]);
    expect(sixtineRefs("prov", "24:7")).toEqual(["24:7", "24:8"]);
    expect(sixtineRefs("prov", "31:3")).toEqual(["31:3", "31:4"]);
    expect(sixtineRefs("prov", "31:24")).toEqual(["31:24", "31:26"]);
    expect(sixtineRefs("prov", "31:26")).toEqual(["31:27"]);
    expect(sixtineRefs("prov", "31:28")).toEqual(["31:27", "31:28"]);
    expect(sixtineRefs("prov", "29:27")).toBeUndefined();
    expect(sixtineRefs("prov", "30:1")).toBeUndefined();
    expect(sixtineRefs("sir", "1:18")).toEqual(["1:18", "1:19"]);
    expect(sixtineRefs("sir", "1:27")).toEqual(["1:28"]);
    expect(sixtineRefs("sir", "1:29")).toBeUndefined();
    expect(sixtineRefs("sir", "19:31")).toEqual(["20:1"]);
    expect(sixtineRefs("sir", "20:1")).toEqual(["20:2"]);
    expect(sixtineRefs("sir", "31:13")).toEqual(["31:14", "31:15"]);
    expect(sixtineRefs("sir", "32:17")).toEqual(["32:21", "32:22"]);
    expect(sixtineRefs("sir", "32:1")).toEqual(["32:1", "32:2"]);
    expect(sixtineRefs("sir", "32:11")).toEqual(["32:13"]);
    expect(sixtineRefs("sir", "32:14")).toEqual(["32:17"]);
    expect(sixtineRefs("sir", "33:10")).toEqual(["33:12"]);
    expect(sixtineRefs("sir", "33:11")).toEqual(["33:13a"]);
    expect(sixtineRefs("sir", "33:13")).toBeUndefined();
    expect(sixtineRefs("sir", "19:5")).toEqual(["19:5", "19:6"]);
    expect(sixtineRefs("sir", "41:3")).toEqual(["41:3", "41:4"]);
    expect(sixtineRefs("sir", "46:6")).toEqual(["46:5", "46:6"]);
    expect(sixtineRefs("job", "16:4")).toBeUndefined();
    expect(sixtineRefs("job", "16:5")).toEqual(["16:4"]);
    expect(sixtineRefs("job", "16:6")).toEqual(["16:5"]);
    expect(sixtineRefs("job", "16:23")).toEqual(["16:22"]);
    expect(sixtineRefs("job", "39:27")).toEqual(["39:27", "39:28"]);
    expect(sixtineRefs("job", "39:30")).toBeUndefined();
    expect(sixtineRefs("job", "39:31")).toEqual(["40:1"]);
    expect(sixtineRefs("job", "39:35")).toEqual(["40:5"]);
    expect(sixtineRefs("job", "40:1")).toEqual(["40:6"]);
    expect(sixtineRefs("job", "40:19")).toEqual(["40:24"]);
    expect(sixtineRefs("job", "40:20")).toEqual(["41:1"]);
    expect(sixtineRefs("job", "40:27")).toEqual(["41:8"]);
    expect(sixtineRefs("job", "41:1")).toEqual(["41:9", "41:10", "41:11"]);
    expect(sixtineRefs("job", "23:14")).toEqual(["23:15"]);
    expect(sixtineRefs("job", "23:15")).toEqual(["23:14"]);
    expect(sixtineRefs("job", "35:3")).toEqual(["35:4"]);
    expect(sixtineRefs("job", "35:6")).toBeUndefined();
    expect(sixtineRefs("job", "36:28")).toEqual(["36:28", "36:28a", "36:28b"]);
    expect(sixtineRefs("job", "19:2")).toEqual(["19:2", "19:3"]);
    expect(sixtineRefs("job", "41:2")).toEqual(["41:11"]);
    expect(sixtineRefs("job", "41:25")).toEqual(["41:34"]);
    expect(sixtineRefs("job", "2:9")).toBeUndefined();
    expect(sixtineRefs("job", "42:17")).toBeUndefined();
    expect(sixtineRefs("sir", "30:16")).toBeUndefined();
    expect(sixtineRefs("sir", "31:21")).toEqual(["31:25"]);
    expect(sixtineRefs("sir", "31:26")).toEqual(["31:31"]);
    expect(sixtineRefs("sir", "32:12")).toEqual(["32:14", "32:15"]);
    expect(sixtineRefs("sir", "32:20")).toEqual(["32:26"]);
    expect(sixtineRefs("sir", "36:16")).toBeUndefined();
    expect(sixtineRefs("sir", "44:24")).toEqual(["44:23"]);
    expect(sixtineRefs("tob", "1:6")).toEqual(["1:6", "1:7"]);
    expect(sixtineRefs("tob", "13:15")).toEqual(["13:14", "13:15"]);
    expect(sixtineRefs("tob", "10:13")).toEqual(["10:12"]);
    expect(sixtineRefs("tob", "5:10")).toEqual(["5:11"]);
    expect(sixtineRefs("tob", "6:17")).toEqual(["6:18", "7:1"]);
    expect(sixtineRefs("song", "5:1")).toEqual(["4:16", "5:1"]);
    expect(sixtineRefs("song", "5:2")).toBeUndefined();
    expect(sixtineRefs("song", "5:17")).toEqual(["6:1"]);
    expect(
      ["1:6", "1:17", "4:17", "5:3", "7:1", "7:5", "7:30", "8:1"].map((r) => sixtineRefs("eccl", r))
    ).toEqual([
      ["1:5", "1:6"],
      ["1:16", "1:17"],
      ["5:1"],
      ["5:4"],
      ["6:11", "6:12"],
      ["7:4"],
      ["7:29", "8:1"],
      undefined,
    ]);
    expect(sixtineRefs("eccl", "8:17")).toEqual(["8:17", "9:1"]);
    expect(sixtineRefs("song", "6:3")).toEqual(["6:4"]);
    expect(sixtineRefs("song", "6:11")).toEqual(["6:11", "6:12"]);
    expect(sixtineRefs("song", "7:1")).toEqual(["6:13", "7:1"]);
    expect(sixtineRefs("song", "7:2")).toBeUndefined();
    expect(sixtineRefs("bar", "3:34")).toEqual(["3:34", "3:35"]);
    expect(sixtineRefs("bar", "3:37")).toEqual(["3:38"]);
    expect(sixtineRefs("bar", "4:1")).toBeUndefined();
    expect(["3:13", "17:17", "5:1"].map((r) => sixtineRefs("wis", r))).toEqual([
      ["3:12", "3:13"],
      ["17:17", "17:18"],
      undefined,
    ]);
    expect(sixtineRefs("wis", "7:2")).toEqual(["7:1", "7:2"]);
    expect(sixtineRefs("epjer", "1:2")).toEqual(["1:1"]);
    expect(sixtineRefs("epjer", "1:5")).toEqual(["1:4", "1:5"]);
    expect(sixtineRefs("epjer", "1:17")).toEqual(["1:15", "1:16"]);
    expect(sixtineRefs("epjer", "1:46")).toEqual(["1:46", "1:47"]);
    expect(sixtineRefs("epjer", "1:73")).toEqual(["1:72"]);
    expect(sixtineRefs("hos", "6:1")).toBeUndefined();
    expect(sixtineRefs("hos", "6:2")).toEqual(["6:1"]);
    expect(sixtineRefs("hos", "6:3")).toEqual(["6:2"]);
    expect(sixtineRefs("hos", "6:12")).toEqual(["6:11"]);
    expect(sixtineRefs("hos", "7:1")).toBeUndefined();
    expect(sixtineRefs("hos", "13:15")).toBeUndefined();
    expect(sixtineRefs("hos", "14:1")).toEqual(["13:16"]);
    expect(sixtineRefs("hos", "14:2")).toEqual(["14:1"]);
    expect(sixtineRefs("hos", "14:10")).toEqual(["14:9"]);
    expect(sixtineRefs("amos", "6:9")).toBeUndefined();
    expect(sixtineRefs("amos", "6:10")).toEqual(["6:9", "6:10"]);
    expect(sixtineRefs("amos", "6:11")).toEqual(["6:10"]);
    expect(sixtineRefs("amos", "6:15")).toEqual(["6:14"]);
    expect(sixtineRefs("amos", "7:1")).toBeUndefined();
    expect(sixtineRefs("jonah", "1:16")).toBeUndefined();
    expect(sixtineRefs("jonah", "2:1")).toEqual(["1:17"]);
    expect(sixtineRefs("jonah", "2:11")).toEqual(["2:10"]);
    expect(sixtineRefs("jonah", "3:1")).toBeUndefined();
    expect(sixtineRefs("hag", "1:14")).toBeUndefined();
    expect(sixtineRefs("hag", "2:1")).toEqual(["1:15"]);
    expect(sixtineRefs("hag", "2:2")).toEqual(["2:1"]);
    expect(sixtineRefs("hag", "2:24")).toEqual(["2:23"]);
    expect(sixtineRefs("zech", "3:2")).toBeUndefined();
    expect(sixtineRefs("zech", "3:3")).toEqual(["3:2"]);
    expect(sixtineRefs("zech", "3:11")).toEqual(["3:10"]);
    expect(sixtineRefs("zech", "4:1")).toBeUndefined();
    expect(sixtineRefs("mal", "4:4")).toBeUndefined();
    const three = new Map([
      ["20:3", ["καὶ", "εἶπεν", "Ἀχαάβ"]],
      ["21:3", ["καὶ", "εἶπεν", "Ναβουθαί"]],
    ]);
    expect(locate("εἶπεν Ναβουθαί", "20:3", three, sixtineRefs("3kgdms", "20:3"))).toEqual({
      ref: "21:3",
      span: [2, 3],
    });
  });
  it("maps the Psalms, whose titles Holmes-Parsons leave without a number", () => {
    expect(sixtineRefs("ps", "1:0")).toEqual(["1:1"]);
    expect(sixtineRefs("ps", "1:1")).toEqual(["1:1"]);
    expect(sixtineRefs("ps", "3:0")).toEqual(["3:1"]);
    expect(sixtineRefs("ps", "3:8")).toEqual(["3:9"]);
    expect(sixtineRefs("ps", "17:0")).toEqual(["17:1", "17:2"]);
    expect(sixtineRefs("ps", "50:0")).toEqual(["50:1", "50:2"]);
    expect(sixtineRefs("ps", "50:1")).toEqual(["50:3"]);
    expect(sixtineRefs("ps", "10:1")).toEqual(["10:1"]);
    expect(sixtineRefs("ps", "10:2")).toEqual(["10:1"]);
    expect(sixtineRefs("ps", "12:6")).toEqual(["12:6"]);
    expect(sixtineRefs("ps", "113:9")).toEqual(["113:9"]);
    expect(sixtineRefs("ps", "115:10")).toEqual(["115:1"]);
    expect(sixtineRefs("ps", "115:14")).toEqual(["115:4"]);
    expect(sixtineRefs("ps", "147:20")).toEqual(["147:9"]);
    expect(sixtineRefs("ps", "118:95")).toEqual(["118:94", "118:95"]);
  });
  it("maps Esther's numbered additions D and E to our lettered verses", () => {
    const d1 = sixtineRefs("esth", "5:1");
    expect([d1?.[0], d1?.at(-1), d1?.length]).toEqual(["5:1a", "5:1k", 11]);
    expect(sixtineRefs("esth", "5:2")).toEqual(["5:1l", "5:1m", "5:1n", "5:1o", "5:1p"]);
    const e = sixtineRefs("esth", "8:13");
    expect([e?.[0], e?.at(-2), e?.at(-1), e?.length]).toEqual(["8:12a", "8:12x", "8:13", 25]);
    expect(sixtineRefs("esth", "1:1")).toBeUndefined();
    const esth = new Map([
      ["8:12", ["καὶ", "ἔδωκεν"]],
      ["8:12a", ["καὶ", "ἔδωκεν", "ἀντίγραφον"]],
    ]);
    // 8:12 is our 8:12 alone, not its lettered parts.
    expect(locate("ἔδωκεν", "8:12", esth, sixtineRefs("esth", "8:12"))).toEqual({
      ref: "8:12",
      span: [2, 2],
    });
  });
  it("in an ordered book, takes the verse nearest the previous note", () => {
    const a = new Map([
      ["1:1a", ["καὶ", "εἶδεν"]],
      ["1:1b", ["ἰδοὺ", "καὶ", "φωνή"]],
      ["1:1c", ["καὶ", "ἦν"]],
    ]);
    expect(locate("καὶ", "1:1", a)).toEqual({ fail: "ambiguous" });
    expect(locate("καὶ", "1:1", a, undefined, "start")).toEqual({ ref: "1:1a", span: [1, 1] });
    expect(locate("καὶ", "1:1", a, undefined, { ref: "1:1b", span: [1, 1] })).toEqual({
      ref: "1:1b",
      span: [2, 2],
    });
    expect(locate("καὶ", "1:1", a, undefined, { ref: "1:1c", span: [2, 2] })).toEqual({
      ref: "1:1c",
      span: [1, 1],
    });
  });
  it("takes `Tot. com.` as the whole verse", () => {
    expect(locate("Tot. com.", "2:9", verses)).toEqual({ ref: "2:9", span: [1, 4] });
  });
});

describe("the committed rows", () => {
  it.each([
    "judg",
    "ruth",
    "1kgdms",
    "2kgdms",
    "3kgdms",
    "4kgdms",
    "lam",
    "3macc",
    "song",
    "bar",
    "epjer",
    "tob",
    "eccl",
    "wis",
    "esth",
    "jdt",
    "1esd",
    "2macc",
    "prov",
    "2esd",
    "sir-prol",
    "sir",
    "job",
    "2chr",
    "1macc",
    "1chr",
    "lev",
    "hos",
    "amos",
    "mic",
    "joel",
    "obad",
    "jonah",
    "nah",
    "hab",
    "zeph",
    "hag",
    "zech",
    "mal",
    "ezek",
    "josh",
    "isa",
    "jer",
    "num",
    "exod",
    "deut",
    "gen",
    "ps",
  ])(
    "are what the notes give (npm run gsb:holmes-parsons -- rows %s)",
    (book) => {
      const r = main(["check", book]);
      expect(r.stderr).toBe("");
      expect(r.code).toBe(0);
    },
    60_000
  );
});
