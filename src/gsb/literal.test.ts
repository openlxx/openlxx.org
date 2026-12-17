// The scripted literal layer's tests: grammar tags, English inflection, the rendering
// rules on small verses with a hand-made lexicon, and real verses rendered
// from data/ with no overrides or pinned verses (so each check is the rules'
// own output). The byte-for-byte regeneration of data/literal/ is in
// pinned.test.ts.

import { describe, expect, it } from "vitest";
import {
  chapterArg,
  chapterLess,
  droppedSupplied,
  englishIng,
  englishPast,
  englishPlural,
  type Env,
  glossSenses,
  indexFormsRows,
  literalChapterKey,
  loadLiteralEnv,
  makeEnv,
  parseTag,
  renderVerse,
  segmentsToYaml,
  tagField,
  verseWarnings,
} from "./literal.js";
import YAML from "yaml";
import { type GlossEntry, schemaLine, type WordOverride, yamlProblems } from "./data-yaml.js";

/** Concordance entries written as in data/lexicon/glosses/ (YAML). */
const glossesFrom = (text: string): GlossEntry[] => YAML.parse(text) as GlossEntry[];
import { readGreekTable, type TableVerse, type WordRow } from "./translation.js";

const row = (n: number, word: string, post: string, lemma: string): WordRow => ({
  n,
  pre: "",
  text: word,
  post,
  lemma,
  strong: "",
  morph: "",
  flags: [],
});

describe("grammar tags", () => {
  it("parses Robinson codes", () => {
    expect(tagField(parseTag("V-2AAI-3S"), "tense")).toBe("A");
    expect(tagField(parseTag("V-RAI-2P-ATT"), "person")).toBe("2");
    expect(tagField(parseTag("P-1GS"), "person")).toBe("1");
    expect(tagField(parseTag("S-1PASF"), "case")).toBe("A");
    expect(tagField(parseTag("N-PRI"), "case")).toBe(false);
  });
});

describe("English morphology", () => {
  it("inflects", () => {
    expect(["make", "carry", "sin", "open"].map(englishPast)).toEqual([
      "made",
      "carried",
      "sinned",
      "opened",
    ]);
    expect(["make", "die", "see"].map(englishIng)).toEqual(["making", "dying", "seeing"]);
    // consonant doubling by rule (one syllable consonant-vowel-consonant) and list
    expect(
      ["blot", "run", "beget", "open", "visit", "snow", "fix", "rain"].map(englishIng)
    ).toEqual([
      "blotting",
      "running",
      "begetting",
      "opening",
      "visiting",
      "snowing",
      "fixing",
      "raining",
    ]);
    expect(["blot", "beg", "prosper"].map(englishPast)).toEqual(["blotted", "begged", "prospered"]);
    expect(["fig tree", "man", "city"].map(englishPlural)).toEqual(["fig trees", "men", "cities"]);
  });
});

// A tiny lexicon and two verses (Genesis 1:3 and 2:7-like).
const senses = glossSenses(
  glossesFrom(`
- {lemma: "καί", senses: [{sense: and, gloss: ["and"], why: "w"}]}
- {lemma: "λέγω", senses: [{sense: say, gloss: ["say", "said"], why: "w"}]}
- lemma: "ὁ"
  senses:
    - {sense: the, gloss: ["the"], why: "w"}
    - {sense: unrendered, gloss: [""], why: "w"}
    - {sense: attributive, gloss: [""], why: "w"}
    - {sense: infinitive, gloss: [""], why: "w"}
    - {sense: absorbed, gloss: [""], why: "w"}
- {lemma: "θεός", senses: [{sense: god, gloss: ["God"], why: "w"}]}
- {lemma: "γίνομαι", senses: [{sense: come-to-be, subject: "it", gloss: ["come to be", "came to be"], why: "w"}]}
- {lemma: "φῶς", senses: [{sense: light, gloss: ["light"], why: "w"}]}
- {lemma: "ἐμφυσάω", senses: [{sense: breathe, gloss: ["breathe", "breathed"], why: "w"}]}
- {lemma: "εἰς", senses: [{sense: into, gloss: ["into"], why: "w"}]}
- {lemma: "πρόσωπον", senses: [{sense: face, gloss: ["face"], why: "w"}]}
- {lemma: "αὐτός", senses: [{sense: pronoun, gloss: ["he", "him", "his", "it", "its"], why: "w"}]}
- {lemma: "ἄνθρωπος", senses: [{sense: human, person: true, gloss: ["human"], why: "w"}]}
- lemma: "μετά"
  senses:
    - {sense: with, gloss: ["with"], why: "w"}
    - {sense: after, object-case: "A", gloss: ["after"], why: "w"}
- {lemma: "γεννάω", senses: [{sense: beget, gloss: ["beget", "begetting"], why: "w"}]}
- {lemma: "Σήθ", senses: [{sense: name, gloss: ["Seth"], why: "w"}]}
- {lemma: "ἡμέρα", senses: [{sense: day, gloss: ["day"], why: "w"}]}
- {lemma: "ἁγιάζω", senses: [{sense: sanctify, gloss: ["sanctify"], why: "w"}]}`)
);
const forms = indexFormsRows(
  (
    "καὶ καί CONJ|εἶπεν λέγω V-2AAI-3S|ὁ ὁ T-NSM|θεός θεός N-NSM|Γενηθήτω γίνομαι V-AOM-3S|" +
    "φῶς φῶς N-NSN|ἐγένετο γίνομαι V-2ADI-3S|ἐνεφύσησεν ἐμφυσάω V-AAI-3S|εἰς εἰς PREP|τὸ ὁ T-ASN|" +
    "πρόσωπον πρόσωπον N-ASN|αὐτοῦ αὐτός P-GSM|τὸν ὁ T-ASM|ἄνθρωπον ἄνθρωπος N-ASM|μετὰ μετά PREP|" +
    "γεννῆσαι γεννάω V-AAN|αὐτὸν αὐτός P-ASM|Σήθ Σήθ N-PRI|τὴν ὁ T-ASF|ἡμέραν ἡμέρα N-ASF|" +
    "ἁγιάζειν ἁγιάζω V-PAN|αὐτήν αὐτός P-ASF"
  )
    .split("|")
    .map((r) => r.split(" "))
);
const env = makeEnv(forms, new Map(), senses, [], new Map(), new Map());

const english = (e: Env, ref: string, words: WordRow[], prev: WordRow[] = []): string =>
  renderVerse(e, ref, words, true, prev)[0]
    .map((s) => s[0])
    .join(" ");

/** Rows from "word/post/lemma" triples, numbered from 1. */
const rows = (spec: string): WordRow[] =>
  spec.split(" ").map((t, i) => {
    const [w, post, lemma] = t.split("/");
    return row(i + 1, w, post, lemma);
  });

describe("rendering rules on a hand-made lexicon", () => {
  it("moves the subject before the verb, splits 'Let ... come to be', adds the speech comma", () => {
    expect(
      english(
        env,
        "gen.1.3",
        rows(
          "καὶ//καί εἶπεν//λέγω ὁ//ὁ θεός//θεός Γενηθήτω//γίνομαι φῶς/·/φῶς καὶ//καί ἐγένετο//γίνομαι φῶς/./φῶς"
        )
      )
    ).toBe("And God said, Let light come to be; and light came to be.");
  });

  // Rule 16a: an unstated third singular subject stays "he/she/it"; a verb
  // joined by καί to the verb before has none; αὐτοῦ is "his" for a person,
  // "his/its" when there is none.
  it("leaves the subject open and joins a καί verb", () => {
    expect(
      english(
        env,
        "gen.2.7",
        rows(
          "καὶ//καί εἶπεν//λέγω τὸν//ὁ ἄνθρωπον//ἄνθρωπος καὶ//καί ἐνεφύσησεν//ἐμφυσάω εἰς//εἰς τὸ//ὁ πρόσωπον//πρόσωπον αὐτοῦ/./αὐτός"
        )
      )
    ).toBe("And he/she/it said the human and breathed into his face.");
  });
  it("resolves a possessive to a person as the nearest agreeing noun", () => {
    expect(
      english(
        env,
        "gen.2.7",
        rows(
          "εἶπεν//λέγω τὸν//ὁ ἄνθρωπον//ἄνθρωπος εἰς//εἰς τὸ//ὁ πρόσωπον//πρόσωπον αὐτοῦ/./αὐτός"
        )
      )
    ).toBe("He/she/it said the human into his face.");
  });
  it("leaves a masculine/neuter pronoun open", () => {
    expect(
      english(
        env,
        "gen.2.7",
        rows("ἐνεφύσησεν//ἐμφυσάω εἰς//εἰς τὸ//ὁ πρόσωπον//πρόσωπον αὐτοῦ/./αὐτός")
      )
    ).toBe("He/she/it breathed into his/its face.");
  });
  it("makes an articular infinitive with its subject a possessive gerund", () => {
    expect(
      english(
        env,
        "gen.5.4",
        rows("μετὰ//μετά τὸ//ὁ γεννῆσαι//γεννάω αὐτὸν//αὐτός τὸν//ὁ Σήθ/./Σήθ")
      )
    ).toBe("After his begetting Seth.");
  });
  it("renders a feminine pronoun for a thing as it", () => {
    expect(
      english(env, "exod.20.8", rows("τὴν//ὁ ἡμέραν//ἡμέρα ἁγιάζειν//ἁγιάζω αὐτήν/./αὐτός"))
    ).toBe("The day to sanctify it.");
  });
  it("keeps every Greek word in the segments, in translation-file form", () => {
    const [segs] = renderVerse(env, "gen.1.3", rows("Γενηθήτω//γίνομαι φῶς/./φῶς"), true);
    expect(segmentsToYaml(env, segs, new Map())).toEqual([
      ["Let", [1, "come-to-be", "γίνομαι"]],
      ["light", [2, "light", "φῶς"]],
      ["come to be.", { cont: 1 }],
    ]);
  });
  // verb: ["come back", "came back", ...] and ["come back", "came", ...] give the particle once.
  for (const v of ['["come back", "came back", "come back"]', '["come back", "came", "come"]']) {
    it(`gives the particle once with ${v}`, () => {
      const s = glossSenses(
        glossesFrom(
          `- {lemma: "ἀναστρέφω", senses: [{sense: return, verb: ${v}, gloss: ["come back", "came back"], why: "w"}]}`
        )
      );
      const f = indexFormsRows([["ἀνέστρεψεν", "ἀναστρέφω", "V-AAI-3S"]]);
      const e = makeEnv(f, new Map(), s, [], new Map(), new Map());
      expect(english(e, "gen.8.9", [row(1, "ἀνέστρεψεν", ".", "ἀναστρέφω")])).toBe(
        "He/she/it came back."
      );
    });
  }
});

describe("lettered chapters (Esther's additions)", () => {
  it("reads chapters, file names and their order", () => {
    expect(["12", "A", "0", "a", "AB"].map(chapterArg)).toEqual([12, "A", false, false, false]);
    expect(["001.yaml", "A.yaml", "book.yaml"].map(literalChapterKey)).toEqual([1, "A", false]);
    expect(
      ["B", 3, "A", 1].sort((a, b) => (chapterLess(a, b) ? -1 : chapterLess(b, a) ? 1 : 0))
    ).toEqual([1, 3, "A", "B"]);
  });
});

// Real verses, rendered from the repository's data (form analyses,
// concordance, phrases) with NO overrides or pinned verses. Expected English
// decided from the Greek in data/greek/.
const real = loadLiteralEnv().env;
const realEnv = makeEnv(real.forms, real.nt, real.senses, real.phrases, new Map(), new Map());
const genVerses: TableVerse[] = [
  "01-gen",
  "02-exod",
  "03-lev",
  "04-num",
  "05-deut",
  "06-josh",
  "07-judg",
  "08-ruth",
  "09-1kgdms",
  "10-2kgdms",
  "11-3kgdms",
  "12-4kgdms",
  "13-1chr",
  "14-2chr",
  "16-2esd",
  "17-esth",
  "25-ps",
  "27-prov",
  "28-eccl",
  "29-song",
  "30-job",
  "35-hos",
  "36-amos",
  "37-mic",
  "38-joel",
  "40-jonah",
  "41-nah",
  "42-hab",
  "43-zeph",
  "45-zech",
  "46-mal",
  "47-isa",
  "48-jer",
  "50-lam",
  "52-ezek",
  "55-dan",
  "22-2macc",
  "33-sir",
].flatMap((b) => readGreekTable(`data/greek/${b}.tsv`));
const verseMap = new Map<string, WordRow[]>();
for (const [r, ws] of genVerses) if (!verseMap.has(r)) verseMap.set(r, ws);

/** The verse before in the same chapter, as the generator passes it. */
function prevVerseWords(ref: string): WordRow[] {
  const p = ref.split(".");
  const chap = `${p[0]}.${p[1]}.`;
  let prev: TableVerse | null = null;
  for (const v of genVerses) {
    if (v[0] === ref) return prev && prev[0].startsWith(chap) ? prev[1] : [];
    prev = v;
  }
  return [];
}
const gen = (e: Env, ref: string): string =>
  english(e, ref, verseMap.get(ref)!, prevVerseWords(ref));

// [ref, ...parts]: the verse's English holds each part ("+") or none ("-").
const HAS: [string, ...string[]][] = [];
const LACKS: [string, ...string[]][] = [];
const has = (ref: string, ...parts: string[]) => HAS.push([ref, ...parts]);
const lacks = (ref: string, ...parts: string[]) => LACKS.push([ref, ...parts]);

// A1. μή opening a question expects "no": a plain yes/no question, not a negation.
has("gen.18.14", "Is utterance impossible beside God?");
has("gen.18.17", "Shall I hide from Abraam");
has("gen.4.9", "am I guard of my brother?");
has("gen.27.38", "Is one blessing to you, father?");
// A2. Prohibitions: μή + second person subjunctive, no subject pronoun.
has("gen.18.3", "do not pass by your servant");
lacks("gen.18.3", "you do not pass");
has("gen.19.7", "do not do evil");
has("gen.19.17", "do not look around", "nor stand");
has("gen.22.12", "Do not cast your hand upon the lad");
has("gen.26.2", "Do not go down into Aigyptos");
has("gen.3.1", "You will not eat at all"); // οὐ μή is not a prohibition
// μή + first/third person subjunctive, μή ποτε: "lest".
has("gen.19.19", "lest the bad overtake me and I die");
has("gen.20.2", "lest ever the men of the city kill him");
// A3. The whole subject phrase moves, or nothing; never across a clause.
has("gen.27.19", "And Iakob his son said to his father");
has("gen.20.2", "But Abimelech king of Gerara sent and took Sarra");
has(
  "gen.21.22",
  "Abimelech and Ochozath his groomsman and Phikol the commander-in-chief of his power said to Abraam"
);
has("gen.24.36", "And Sarra the woman of my");
has("gen.24.12", "said, Lord the God of"); // vocative not moved, no [the]
has("gen.27.35", "Your brother having come with deceit took your blessing");
has("gen.24.65", "But the servant said, This is my");
lacks("gen.28.20", "I preserve");
has("gen.9.22", "And Cham the father of Chanaan saw the nakedness of his father");
has("gen.9.23", "And Sem and Iapheth having taken the garment");
has(
  "gen.7.21",
  "And every flesh moving upon the earth of the birds and the livestock and the beasts died"
);
has("gen.10.10", "beginning of his/its kingdom came to be Babylon");
has("gen.25.11", "God blessed Isaak his son");
has("gen.26.5", "Abraam your father obeyed");
has("gen.12.7", "Abram built there altar");
has("gen.21.20", "but he came to be archer"); // a person predicate gives the gender
has("gen.20.7", "because he is prophet");
has("gen.12.18", "that she is your woman");
has("gen.20.9", "What [is] this you did to us?");
has("gen.19.38", "But also the younger bore son");
has("gen.8.9", "And the dove not having found rest");
has("gen.12.11", "I know that");
has("gen.19.13", "Because we destroy this place");
has("gen.22.12", "that you fear God");
has("gen.4.26", "son came to be"); // a dative possessor: the person is the subject
lacks("gen.22.1", "Abraam said"); // Ἀβραὰμ Ἀβραάμ is a call
has("gen.27.1", "and called Esau his older son"); // undecidable: Greek order, no false actor
has("gen.27.18", "who are you, child?");
has("gen.3.8", "both Adam and his woman hid"); // ὅ τε X καὶ Y
has("gen.18.4", "Let water be taken indeed"); // past the particle δή
has("gen.15.14", "after these they will go forth"); // a preposition's object is no subject
has("gen.14.16", "and Lot his brother he/she/it turned back"); // a fronted object with its apposition
has("gen.18.10", "and Sarra your woman will have son"); // past a plain object
// A4. Subjects of articular infinitives: possessive gerunds.
has("gen.19.16", "in [the] lord's sparing him");
has(
  "gen.19.29",
  "in [the] lord's rubbing out all the cities",
  "in [the] lord's overturning the cities"
);
has("gen.13.14", "after Lot's being separated from him");
has("gen.16.3", "of Abram's dwelling");
has("gen.27.1", "after Isaak's growing old");
has("gen.8.7", "until the water's being dried up from the earth");
has("gen.19.19", "of my soul's living");
has("gen.20.6", "of your not sinning into me");
has("gen.28.15", "until my doing all");
has("gen.24.33", "until my speaking my utterances");
has("gen.27.33", "before your going in");
has("gen.11.2", "in their moving");
has("gen.28.6", "in blessing him"); // a transitive infinitive's pronoun is its object
// A5. Genitive absolutes.
has("gen.18.1", "he being seated upon the door");
has("gen.24.30", "he having stood upon the camels");
has("gen.25.6", "he further living");
// B. Mechanics.
lacks("gen.13.8", "Let  not");

// Second fix round (2026-11-28, ursinia-vff.47).
// 1. A neuter plural subject takes a plural English verb, before or after it.
has("gen.43.30", "for his bowels were being twisted together");
has("gen.40.17", "the birds of the heaven were devouring them");
has("gen.49.24", "And their bows were crushed with might");
has("gen.22.20", "Melcha and she has borne");
// 2. A name's case: apposition after a title or a preposition, an open dative.
has("gen.35.9", "But God appeared to Iakob");
has("gen.29.29", "But Laban gave to Rhachel his daughter Balla");
has("gen.36.15", "chief Thaiman, chief Omar");
has("gen.36.16", "these [are] chiefs of Eliphas");
has("gen.29.18", "concerning Rhachel your younger daughter");
has("gen.45.21", "by Pharao the king");
has("gen.49.29", "in the field of Ephron the Chettaios");
has("gen.25.9", "the field of Ephron of Saar the Chettaios");
has("gen.10.16", "And the Iebousaios and the Amorraios");
// 3. The one pronoun of a transitive articular infinitive after a
// preposition of time or a noun is its subject; bare τοῦ is a purpose.
has("gen.38.17", "until your sending");
has("gen.38.28", "in her bearing");
has("gen.25.24", "And the days of her bearing were filled");
has("gen.39.15", "But in his hearing that");
has("gen.41.32", "God will hurry to do it");
has("gen.4.15", "to Kain not to take him away all the [one] finding him");
has("exod.20.20", "on account of testing you");
// 4. The subject phrase moves whole.
has("gen.32.4", "So your servant Iakob says");
has("gen.43.8", "and both we and you and our baggage may not die");
has("gen.47.19", "and we and our land will be servants of Pharao");
has("gen.38.25", "these are");
has("gen.43.27", "Is your older father healthy");
// 5. A negation stays with its verb when δέ/γάρ moves; ἄν with a past
// indicative is "would have", with an optative "would".
has("gen.40.23", "But the chief cupbearer did not remember Ioseph");
has("gen.8.21", "therefore I will not add further to strike");
has("gen.43.10", "For if we did not delay, already we would have returned twice");
has("gen.31.27", "I would have sent you out");
has("gen.44.8", "how would we steal");
has("gen.6.4", "as ever the sons of God were entering");
// 6. κύριος: always "lord", God or a human lord (owner, 2026-12-02, #130).
// No "[the]" for a plural, a possessed one, or one past a genitive pronoun
// after its article; capitalized only at a sentence or speech opening.
has("gen.19.2", "Behold, lords, turn aside");
has("gen.49.23", "and lords of arrows");
has("1kgdms.25.14", "to bless our lord");
has("prov.27.18", "who guards the lord of himself/itself");
lacks("prov.27.18", "[the] lord");
has("judg.6.22", "Ah Ah, my lord lord, because");
has("ps.117.25", "O lord, save indeed, O lord, prosper indeed.");
has("3kgdms.17.20", "said, Alas lord, the testifier");
has("dan.2.4", "in Syriac, Lord king,");
has("deut.1.6", "The lord our God spoke to us");
has("deut.3.24", "Lord the God, you began");
has("gen.39.3", "lord knew that [the] lord [is] with him");
has("gen.32.4", "to my lord Esau");
has("gen.24.50", "[the] lord");
has("gen.4.13", "to the lord");
has("gen.18.27", "to the lord");
// 7. Speech opening at a name, a hanging nominative, a capital after a
// preposition or article (a name, not speech).
has("gen.16.8", "said to her, Hagar maidservant of Sara, from where do you come?");
has("gen.17.15", "But God said to Abraam, Sara your woman,");
has("gen.24.40", "And he/she/it said to me, The lord God,");
has("gen.34.8", "And Emmor spoke to them saying, Sychem my son preferred");
has("gen.30.13", "And Leia said, Happy [am] I");
has("gen.31.11", "according to sleep, Iakob Iakob.");
has("gen.33.17", "And Iakob departs into Tents;");
has("gen.42.22", "saying, Do not wrong the lad");
// 8. First singular or third plural (ἔλαβον, ἴδον): by a cue in the sentence.
has("gen.48.22", "which I took out of hand");
has("gen.50.11", "And the inhabitants of the land of Chanaan saw");
has("gen.12.15", "And the rulers of Pharao saw her");
// Third fix round (2026-11-28, ursinia-vff.55).
// 1. Indeclinable names.
has("exod.5.1", "These the lord God of Israel says");
lacks("exod.28.3", "Aaron will make");
has("exod.28.4", "to Aaron and to his sons");
has("exod.8.5", "Say to Aaron your brother");
has("exod.8.16", "Say to Aaron,");
has("exod.10.26", "to serve the lord our God");
// 2. A genitive pronoun after a verb taking the genitive is its object.
has("exod.7.4", "And Pharao will not hearken to you");
has("exod.6.12", "how will Pharao hearken to me?");
has("exod.3.18", "they will hearken to your voice", "you and the senate of Israel will go in");
has("gen.23.6", "but hear us.", "in our choice tombs bury your dead", "no one of us");
has("exod.2.6", "the daughter of Pharao spared him");
// 3. Third person imperatives.
has("exod.5.7", "let them go and let them gather to themselves straws");
has("exod.5.9", "let them care for these");
has("exod.19.24", "but let not the priests and the people force");
has("exod.34.3", "And let no one go up", "and let not the sheep and the oxen graze");
has("exod.19.22", "And let the priests drawing near to the lord God be sanctified");
has("exod.36.6", "Let man and woman no longer work");
has("gen.23.9", "let him/her/it give to me the double cave");
has("gen.27.29", "And let nations slave for you");
has("gen.1.20", "Let the waters bring out creeping things");
// 4. Negation scope.
has("exod.23.33", "they may not make");
lacks("exod.23.33", "not to sin");
has("exod.22.28", "you will not say badly.");
has("exod.33.15", "If you yourself do not go, do not lead me up");
has("exod.22.14", "but the lord not be with him");
has("exod.23.29", "so that the earth may not come to be wilderness");
has("deut.6.12", "lest you forget");
has("deut.6.14", "You do not go behind");
// 5. Subject phrases with a numeral, πᾶς, a collective, ἕκαστος.
has("exod.7.25", "And seven days were filled up");
has("exod.21.18", "But if two men revile");
has("exod.32.3", "And all the people took off the golden earrings");
has("exod.12.6", "all the multitude of gathering of sons of Israel will slaughter it");
has("exod.23.17", "every male of you will be seen");
has("exod.11.2", "let each request");
// 6. The rest.
has("gen.13.12", "in land of Chanaan");
has("exod.10.19", "in all land of Aigyptos");
has("gen.21.23", "swear to me by God");
has("gen.22.16", "By myself I swore");
has("gen.31.53", "swore by the fear");
has("exod.2.10", "But the little child having grown up");
has("gen.29.9", "Further he/it speaking to them");
has("gen.44.4", "But they having gone forth the city");
has("exod.19.4", "You yourselves have seen");
has("exod.20.23", "to you yourselves silver gods");
has("exod.5.11", "collect to yourselves");
has("exod.6.26", "Aaron and Moyses, to whom");
has("gen.42.28", "What [is] this God did to us?");
has("gen.37.10", "What [is] this dream which you dreamed?");
has("exod.4.2", "What is this the [thing] in your hand?");
has("exod.2.14", "Who installed you ruler");
has("exod.25.11", "with pure gold");
has("exod.30.19", "with water");
has("exod.25.11", "you will gild it over");
has("exod.3.22", "silver and golden articles");
// 7. Legal and cultic prose.
has("lev.1.9", "he/she/it is fruit offering");
has("lev.1.9", "all the [things] upon the altar");
has("deut.6.10", "And it will be whenever");
has("deut.6.5", "out of your whole mind");
has("exod.26.25", "And eight columns will be");
lacks("exod.40.38", "he/she/it was fire");
// Fourth fix round (2026-11-28, ursinia-vff.56-.59).
// 1. Pronoun antecedents.
has("lev.3.7", "If lamb he/she/it bring near his gift");
has("num.30.5", "all her vows", "against her soul", "will cleanse her");
has("lev.8.7", "clothed him/it the undergarment");
// (round 6, R6.1: "acceptable to him to make atonement concerning him", below)
has("deut.14.21", "in milk of its mother");
has("lev.20.24", "I will give to you her/it in property");
has("lev.26.43", "in its being laid waste");
// 2. A καί-joined verb gets its pronoun after another subject.
has("lev.5.10", "and he/she/it will be forgiven to him");
has("lev.16.13", "and he/she/it will not die");
has("lev.4.23", "and he/she/it will offer his gift");
has("gen.5.5", "and he/she/it died");
lacks("gen.35.19", "he/she/it was buried");
// 3. Subject and predicate.
has("lev.2.1", "he/she/it is sacrifice.");
has("lev.18.8", "he/she/it is shame of your father.");
has("lev.18.7", "for she is your mother");
has("lev.8.27", "brought them up removed portion");
has("num.19.7", "And the priest will launder his garments");
has("num.32.23", "whenever the bad overtake you");
has("deut.19.12", "And the senate of his/its city will send");
has("deut.4.20", "But God took you");
// 4. Negation.
has("deut.31.6", "nor at all will he/she/it spare you nor at all will he/she/it forsake you");
has("deut.13.8", "nor at all will you shelter");
has("deut.14.3", "You will not eat any abomination.");
has("deut.4.26", "you will not spend long days");
has("lev.27.20", "will no longer redeem at all");
has("num.32.8", "Did your fathers not do so");
// a second οὐ-question after an earlier one (crashed)
has("3kgdms.22.18", "prophesy");
has("num.32.18", "We will not turn back at all");
lacks("gen.9.11", "any flesh");
// 5. Infinitives with an accusative subject.
has("deut.14.23", "choose his name to be called upon there");
has("num.35.11", "the murderer to flee there");
has("deut.4.14", "you to do them");
// 6-7. Speech, comparatives, phrases, land, διὰ παντός, middle senses.
has("num.30.1", "to the rulers of the tribes of Israel saying, This");
has("deut.1.28", "mightier than you");
has("gen.22.18", "because you obeyed my voice");
has("num.16.33", "they perished out of [the] midst of the gathering");
has("num.28.10", "through all");
has("gen.12.1", "out of your land", "into the land which");
has("lev.20.24", "You, inherit their land");
lacks("gen.1.1", "land");
has("num.11.29", "And who may give");
// Genesis pins retired (#71): README "Added in the Genesis cleanup".
// Article + genitive demonstrative + noun: the demonstrative after its noun.
has("gen.44.30", "out of the soul of this;");
has("gen.48.6", "upon the lots of those");
// Articular infinitives with words between the article and the infinitive.
has("gen.35.17", "in her bearing severely");
has("gen.47.29", "kindness and truth not to bury me");
has("gen.39.23", "because of the lord's being with him");
has("gen.39.9", "because of your being his woman");
has("gen.42.16", "until your utterances' coming to be apparent");
// (γίνομαι's subject of members joined by καί stays after it)
has("exod.9.28", "from coming to be voices of God and hail and fire");
// Τί + article + noun + τοῦτο + a second person verb.
has("gen.44.15", "What [is] this matter you did?");
// Rule faults of #72: README "Added for the Pentateuch faults".
// οὐ-questions past a demonstrative before εἰμί.
has("exod.14.12", "Was this not the utterance which we spoke");
has("exod.16.23", "said to them, Is this not the utterance which");
// An interrogative, adverbs, then the verb: the adverbs after it.
has("exod.5.15", "Why do you do so to your house servants?");
has("gen.31.26", "Why did you run away secretly");
// πᾶς after its article and noun: "all the".
has("exod.13.22", "in front of all the people.");
lacks("deut.12.19", "all the Leuites");
// A predicate adjective before a first or second person εἰμί.
has("exod.6.12", "But I am speechless.");
has("gen.3.10", "because I am naked");
has("deut.7.14", "You will be blessed");
// Round 1 (#72-#83): readings and tags.
// A capital after a word with no punctuation is a name's: the lowercase
// form row λιβάνου (frankincense) gives the name Λίβανος, and the capital
// row Φοίνικες gives the lowercase φοίνικες "palms".
has("josh.11.17", "the plains of Libanos");
has("3kgdms.6.29", "and palms");
lacks("3kgdms.6.29", "Phoinikes");
has("isa.39.2", "the house of the nechotha");
// a capital only opening speech decides nothing (Διά stays "Because of")
has("exod.2.13", "Because of what do you beat");
// The thousands sign ͵ has no English.
lacks("2esd.2.37", "͵");
// A superlative gloss "most" is not doubled.
lacks("2chr.25.9", "most most");
// The plural πρεσβύτεροι is the office, a noun: "the elders of", no "than".
has("exod.19.7", "the elders of the people");
has("ezek.8.1", "the elders of Ioudas were seated");
lacks("ezek.8.1", "than");
// First singular or third plural: καί past a negation, asyndeton, an
// object με; a twin reading made for the form the rows give only once.
has("song.5.6", "I sought him and I did not find him");
has("4kgdms.19.25", "I formed her/it, I gathered her/it");
has("isa.41.9", "I chose you and I did not forsake you");
has("dan.7.15", "my cogitations were troubling me");
// A noun spelled like a finite verb is the verb after a negation.
has("jer.5.9", "my soul will not avenge");
// After τί a present second plural asks: the indicative.
has("jer.2.29", "Why do you speak to me?");
has("2kgdms.19.11", "Why do you come to be last");
has("ruth.1.11", "why do you go with me?");
// Round 2 (#72-#83): names and appositions.
// A name whose sense is not called `name` is still a name: no article.
has("2chr.18.23", "struck Michaias");
// A person's name after a title with (apposition person) is in apposition,
// in the title's case, with no "of"; a land's or people's name stays the
// genitive; a woman's name only after a feminine title.
has("3kgdms.15.18", "the king Asa sent");
has("3kgdms.4.1", "the king Salomon was reigning");
has("3kgdms.1.37", "of my lord the king Dauid");
has("isa.41.21", "the king of Iakob");
has("esth.5.6", "queen Esther");
has("esth.2.17", "the king fell in love with Esther");
// The genitive right after a kin noun or title is its own, even when the
// verb takes a genitive: the subject moves whole, and no "over".
has("4kgdms.13.1", "Ioachas son of Eiou reigned");
lacks("4kgdms.13.1", "over Eiou");
has("gen.36.32", "Balak son of Beor reigned");
has("2kgdms.8.9", "Thouou the king of Hemath heard");
// (but "the king" alone, and a kin noun with a possessive, leave the
// genitive to the verb)
has("3kgdms.12.15", "the king did not hear the people");
has("gen.26.5", "your father obeyed my voice");
// An anarthrous υἱός before a name is in apposition to the name before it.
has("2esd.13.4", "upon Rhamoth son of Oureia");
// After a name, the article + τοῦ + a name is the patronymic.
has("josh.24.9", "Balak the [one] of Sepphor king of Moab");
has("1chr.27.16", "Eliezer governing the [one] of Zechrei");
// A name after a person noun with a possessive is in apposition and shares
// its helper.
has("3kgdms.8.53", "in hand of your bondman Moyses");
// A gentilic keeps its article; a name after ἐγώ is its apposition.
has("2kgdms.11.24", "your bondman Oureias the Chettaios died");
has("dan.10.7", "I Daniel saw");
// Round 3 (#72-#83): capitals, speech and phrases.
// A capital divine title, and a capital genitive after its noun, is no speech.
has("zech.1.12", "Lord Almighty,");
lacks("zech.1.12", "Lord, Almighty");
has("ps.82.19", "you are alone Most high");
has("deut.32.51", "upon the water of Contention");
has("lam.3.38", "Out of mouth of Most high");
has("eccl.12.10", "Convener sought");
// ... but a capital genitive after a name opens speech (Ἰσραήλ Ἑσπέρας).
has("exod.16.6", "Israel, Of evening");
// κύριος after a verb of saying and its addressee opens speech when it
// cannot be the verb's subject; after the frame τάδε λέγει + subject a
// capital nominative name does.
has("exod.3.16", "you will say to them, The lord God");
has("josh.24.24", "said to Iesous, [The] lord we will serve");
lacks("num.11.11", "said to, [The] lord");
has("amos.3.11", "says, Tyros");
// A participle's object and an infinitive's subject are not speech.
lacks("4kgdms.23.16", "standing, Ieroboam");
// Names given: past a genitive, after καί, but not a finite verb or a
// sentence with a first or second person verb.
has("exod.17.7", "the name of that place Trial, and Revilement");
has("ps.88.27", "will call upon me, You are my father");
has("lam.4.15", "call them, Withdraw");
// A capital article opening speech is not attributive.
has("ezek.3.27", "says, Let the [one] hearing hear");
// Κύριος (ὁ) θεός with a possessive: inside the name; no "[the]" after a
// possessive; after the name a nominative participle is "the [one]".
has("jonah.2.1", "prayed to the lord his God");
has("2chr.14.2", "in sight of [the] lord his God");
has("1chr.22.19", "to the lord your God");
has("1chr.28.2", "of feet of our lord");
has("1kgdms.1.20", "from [the] lord God Sabaoth");
has("job.31.28", "in front of [the] lord the most high");
has("isa.42.5", "So the lord God says the [one] having made the heaven");
// Phrases and the adverbial καί.
has("deut.22.10", "upon the same");
has("deut.2.14", "until which we passed by");
has("eccl.12.1", "until which the days");
has("num.14.11", "Until what does this people provoke me?");
has("ps.126.1", "in vain the [ones] building it toiled");
has("ps.61.3", "For also he");
has("job.31.5", "but if also my foot");
// Round 4: what can be a subject. An anarthrous nominative adjective with
// no noun beside it heads the subject (not before εἰμί/γίνομαι, a passive
// of naming, or a predicate of state after the verb).
has("prov.28.1", "Ungodly");
lacks("prov.28.1", "He flees ungodly");
has("prov.14.15", "Guileless believes");
has("hos.7.9", "Foreign devoured");
has("zech.9.6", "aliens will reside");
has("dan.11.34", "many will be gathered together");
has("gen.25.21", "because barren was");
has("lev.13.45", "unclean he will be called");
has("dan.6.18", "stayed overnight unfed");
has("2chr.34.2", "turn aside right");
// A neuter after its object pronoun is the subject, but not after a verb
// of two accusatives; a neuter adjective with a passive or a verb of coming.
has("ezek.3.12", "spirit took me up");
has("job.6.14", "Mercy renounced me");
has("deut.8.3", "fed you the manna");
lacks("exod.35.31", "spirit filled");
has("jer.5.12", "bad will not come upon us");
lacks("ps.100.7", "unrighteous did not");
// No impersonal "it" beside a subject before γίνομαι; a gender from a
// participle past δέ or καί; a participle's object is no subject.
has("job.12.4", "man and blameless came to be");
has("exod.32.1", "what has come to be");
lacks("1kgdms.10.12", "this came to be");
has("lam.1.11", "she came to be disgraced");
has("prov.31.13", "she made");
has("gen.39.12", "he fled");
has("job.24.14", "he handed them over");
has("ps.77.9", "casting bow were turned");
// Motion verbs are intransitive; a neuter plural subject of article and
// adjective or participle takes a plural verb.
has("judg.6.21", "fire went up");
has("isa.21.9", "its handmade were crushed");
has("jer.17.16", "before your face are");
has("1chr.15.29", "and came until city");

// Round 5: the whole subject phrase moves. An articular participle subject
// takes its object along when the verb needs none (not active, or its
// object pronoun before), not when the verb is the participle's own lemma.
has("ps.34.4", "the [ones] seeking my soul be abashed");
has("exod.15.15", "the [ones] residing Chanaan melted");
has("lev.26.17", "the [ones] hating you will pursue you");
lacks("num.6.20", "having vowed wine");
lacks("isa.45.9", "plowing the earth");
lacks("josh.2.22", "chasing all the ways");
// Past a comparison right after the verb, a dative object with the
// subject's possessive, a genitive object, an anarthrous neuter object.
has("ps.78.5", "Your zeal will be kindled as fire");
has("hos.7.6", "their hearts were stoked as oven");
has("1kgdms.25.26", "come to be as Nabal");
lacks("jer.25.38", "lodging place forsook");
lacks("hos.6.3", "he will come");
has("ps.118.25", "My soul was glued to the floor");
has("ps.68.34", "Because the lord hearkened to the needy");
has("ps.79.11", "Her/its shadow covered mountains");
// Two verbs joined by καί share the subject after the second; not a
// negated or existential second verb.
has("ps.83.3", "My soul yearns and fails");
has("4kgdms.19.36", "Assyrioi departed and went and turned");
lacks("ezek.34.6", "seeking out was scattered");
// "let" before the whole subject: its moved possessive, all its members.
has("prov.4.25", "Let your eyes");
has("jonah.3.7", "Let not the humans and the livestock");
// Object pronouns before the verb go after it; a wish's pronoun stays "they".
has("gen.48.4", "I will grow you");
has("prov.4.8", "so that he/she/it may embrace you");
lacks("4kgdms.23.25", "Like he");
has("jer.17.18", "may they be terrified");
// Round 5b: not πᾶς's pronoun, one of a μήτε pair, or μέλλω's/θέλω's
// infinitive's; a dative after the verb's accusative pronoun; the object
// pronoun before a multi-word verb's last words; a neuter after its subject.
has("isa.54.17", "all them you will defeat");
has("3kgdms.3.26", "Nor to me nor to her let");
has("gen.25.22", "If so to me he/she/it is about to come to be");
has("judg.20.5", "me they wanted to murder");
has("deut.15.15", "I command you to do");
has("gen.13.15", "I will give it to you");
has("job.10.11", "you strung me together");
has("1kgdms.17.47", "will hand you over into");
has("jer.5.22", "will not step over it");
// R5.4: a genitive after the subject stays the subject's when an active
// verb's accusative follows, or a name after a verb of filling, or the head
// is a title; a verb's genitive articular infinitive stays the verb's.
has("esth.2.1", "the king abated from the fury");
has("3kgdms.8.11", "glory of [the] lord filled the house");
has("4kgdms.10.21", "the house of Baal was filled");
has("hab.2.14", "will be filled full with knowing the glory");
has("jer.40.7", "all the chiefs of the power in field heard");
// R5.7: a passive of naming's name and subject; an accusative relative before
// a deponent; a person noun after a bare neuter object; a nominative
// relative's object after its verb; an accusative demonstrative object.
has("isa.60.18", "your walls will be called Salvation");
has("isa.61.6", "you will be called priests of [the] lord");
has("jer.35.14", "Sons of Ionadab son of Rhechab stood utterance, which he/she/it commanded");
has("lam.2.17", "which he/she/it pondered");
lacks("isa.41.22", "which it will befall");
has("jer.10.25", "which did not call upon your name");
has("ezek.30.18", "cloud will cover this");
lacks("isa.33.8", "is lifted these");
// R5.8: a nominative after a second person imperative is addressed, set off
// by commas; a genitive object after a vocative takes the verb's helper.
has("ps.102.1", "Bless, my soul, the lord");
has("jer.50.21", "avenge, knife, and obliterate");
has("ps.134.1", "laud, bondmen,");
lacks("gen.38.11", "Be seated, widow");
has("ps.26.7", "Hearken, lord, to my voice");
has("1kgdms.23.11", "Lord the God of Israel");
// R5.1: an intransitive verb leaves the object to the participle subject; an
// articular participle before its noun, or after its head's genitive.
has("exod.4.19", "the [ones] seeking your soul have died");
has("hab.2.8", "all the left behind peoples will despoil");
has("2chr.35.17", "the sons of Israel the [ones] having been found made the phasek");
has("ps.118.79", "the [ones] knowing your witnesses turn again");
has("exod.5.14", "were scourged by the overseers");
lacks("ezek.42.13", "the holy of the holy will eat");
// R5.3: the subject after an object and a prepositional phrase, after two
// prepositional phrases, after a complementary infinitive, past a first
// person pronoun, and shared past a predicate before γίνομαι.
has("amos.7.4", "[the] lord called the justice in fire");
has("ezek.14.1", "And men of Israel came to me out of the elders");
has("3kgdms.20.35", "the human did not want to strike him");
has("dan.10.8", "strength was not forsaken in me");
has("ps.76.19", "the earth was shaken and atremble came to be");
lacks("3kgdms.3.12", "as you it has");
// R5.5: a last member with its own verb is that verb's subject.
has("isa.40.7", "The grass was dried up and the flower fell out");
has("isa.3.8", "Ierousalem has been abandoned and Ioudaia has fallen together");
has("deut.20.5", "lest he/she/it die in the war and other human");
has("2chr.10.3", "Ieroboam came and all the assembly came");
// R5.2: what the subject keeps: an article with a genitive or adjective,
// πᾶς after its noun, its moved possessive past a prepositional phrase, a
// genitive after a passive of hearing; a title participle takes no phrase.
has("mic.4.8", "the beginning the first will go in");
has("ps.66.4", "let peoples all acknowledge");
has("isa.55.2", "your soul will indulge in good");
has("ezek.36.15", "dishonor of nations will not be heard");
has("jer.38.27", "word of [the] lord was not heard");
has("ezek.46.2", "the [one] heading will go in according to the way");
has("gen.8.1", "God remembered Noe");
// A perceiving verb with a clause after leaves the object to its participle
// subject; a singular neuter accusative is no plural verb's subject.
has("1kgdms.31.5", "the [one] lifting his/its articles saw that");
has("2esd.4.1", "the [ones] afflicting Iouda and Beniamin heard that");
has("isa.44.15", "the remaining they worked");
// Round 6 (R6.3): a place is a thing for pronouns and relatives; an
// indeclinable woman's name is feminine; a person's slot passes over a place.
has("josh.21.13", "the [things] set apart with it");
has("1chr.18.1", "took Geth and its villages");
has("dan.4.30", "Babylon, which I built");
has("nah.1.5", "from his/its face");
has("gen.38.26", "did not give her Selom");
has("1chr.2.4", "Thamar his bride");
has("1kgdms.25.40", "spoke to her saying");
has("1chr.21.15", "into Ierousalem to destroy her/it utterly");
lacks("1chr.21.15", "of her destroying");
// R6.1: a dative after an adjective (δεκτὸν αὐτῷ) is a person's, not the
// thing the adjective is said of. R6.2: a victim's blood passes over the
// name after οἱ υἱοί and Κύριος after ἔναντι.
has("lev.1.3", "acceptable to him in front of");
has("lev.1.4", "acceptable to him to make atonement concerning him.");
lacks("lev.1.11", "his blood");
// R6.4: no antecedent in a time phrase or among the addressed.
has("ps.105.1", "into the age his mercy");
has("ps.148.3", "laud him, all the stars");
// R6.5: ὁ ἄνομος is a person. R6.6: a one-word heading is no antecedent.
has("ezek.3.18", "from his ways of his living");
has("lam.1.13", "Out of his/its height");
// R6.7: the intensive and the identifying αὐτός.
has("dan.5.5", "In that hour itself fingers");
has("2esd.14.17", "was doing the work itself");
has("job.31.15", "in the same belly");
has("prov.9.12a", "but the same will pursue");
has("judg.19.30", "put to you yourselves");
has("1kgdms.9.19", "I am he");
lacks("gen.11.11", "himself");
// R6.8: a reflexive is its clause's subject's.
has("song.3.9", "made to himself");
has("job.24.22", "the life of himself");
has("lam.1.4", "embittered in herself");
has("2kgdms.2.7", "anointed me upon itself");
has("gen.22.3", "took along with himself");
// R6.9: a relative clause ends at an unjoined finite verb; a relative with no
// antecedent heading the main verb, or after εἰμί, is "who".
has("prov.17.9", "Who hides wrongdoings seeks friendship, but who hates to hide sets at odds");
has("exod.30.33", "who ever give from him/it to alien, will be destroyed");
has("prov.11.24", "They are who");
has("2esd.4.18", "you sent to us was called");
has("dan.6.20", "whom you serve continually, has saved you");
has("dan.6.7", "or deem worthy", "the king, will be thrown");
lacks("isa.64.11", "he came to be");
has("2chr.32.25", "gave to him/it Hezekias repaid");
has("lev.11.34", "which is drunk in every container will be unclean");
has("jer.36.28", "the little paper which the king");
has("4kgdms.7.13", "the horses left behind which were");
has("isa.65.3", "the demons which are not");
has("zech.7.7", "Are these not words which");
// Round 7 (#72-#83): supplied linking verbs (owner Q7), existentials, καὶ
// ἔσται, predicates around εἰμί.
has("exod.6.2", "said to him, I [am] [the] lord;");
has("gen.28.15", "behold I [am] with you");
has("gen.40.18", "This [is] his interpretation");
has("deut.27.16", "Cursed [is] the [one] dishonoring");
has("exod.9.27", "the lord [is] righteous, but I and my people [are] ungodly");
has("ps.18.8", "The law of the lord [is] unblemished");
has("gen.1.2", "and darkness [was] over the abyss");
has("gen.38.1", "to whom name [was] Heiras");
has("2kgdms.13.1", "and name to her [was] Themar");
has("gen.4.21", "And name to his brother [was] Ioubal");
has("2kgdms.1.4", "What [is] this word?");
has("ps.88.9", "who [is] like you?");
lacks("gen.27.19", "I [am] Esau");
lacks("dan.8.27", "I [am] Daniel");
lacks("gen.2.9", "[was] known");
lacks("eccl.1.1", "[are] in");
lacks("1chr.11.32", "[is]");
lacks("num.1.21", "[is] out");
lacks("gen.13.9", "[am] into");
has("judg.17.6", "[there] was not king in Israel");
has("1kgdms.25.2", "And [there] was human in Maan");
has("deut.33.26", "[There] is not as if God");
has("eccl.4.1", "[there] is not comforting to them");
has("1kgdms.14.39", "[there] was not the [one] answering");
lacks("gen.4.22", "[there]");
lacks("2chr.5.11", "[there]");
lacks("3kgdms.22.33", "[there]");
lacks("ezek.8.4", "there [there]");
lacks("job.18.19", "[There]");
has("gen.19.26", "gazed into the [things] behind");
has("3kgdms.3.2", "upon the high [places]");
lacks("gen.7.20", "[places]");
lacks("josh.16.3", "the [one] below");
has("hos.1.5", "And it will be in that day I will crush");
has("joel.3.18", "And it will be in that day");
has("gen.9.14", "And it will be in my massing clouds");
lacks("deut.28.46", "it will be");
lacks("zeph.1.10", "And it will be");
has("exod.22.25", "you will not be pressing him");
has("ezek.16.14", "since he/she/it was completed");
has("mal.1.7", "Table of [the] lord is polluted");
has("ezek.2.5", "since he/she/it is house exasperating");
has("song.8.9", "If he/she/it is wall");
has("2chr.23.6", "because they are holy");
has("1chr.4.14", "because they were artisans");
has("dan.5.11", "The human was knowledgeable");
has("dan.7.17", "These great beasts are four kingdoms");
has("eccl.1.10", "See this is new");
has("eccl.3.18", "that they are livestock");
has("ps.85.1", "because I am poor and needy");
has("ps.39.18", "But I am poor and needy", "you are my helper and my protector");
has("ps.31.7", "You are my refuge");
has("3kgdms.18.27", "because he is God");
has("zech.5.9", "behold two women going out");
has("2kgdms.21.2", "the Gabaoneitai are not sons of Israel");
has("job.5.5", "will not be exempt");
lacks("2chr.16.8", "were Libyes");
lacks("lev.19.36", "will be weight-stones");
// Round 8: infinitives and genitive absolutes
has("ezek.18.23", "and him to live");
has("3kgdms.2.1", "drew near him to die");
has("deut.28.27", "so as not you to be able to be healed");
has("isa.7.15", "before his knowing");
has("isa.7.16", "before the little child's knowing good");
has("josh.2.8", "before their lying down");
has("4kgdms.6.32", "before the angel's coming");
lacks("isa.8.4", "before or");
has("josh.23.1", "after [the] lord's resting Israel");
has("1kgdms.20.15", "in [the] lord's uplifting the enemies of Dauid");
has("exod.16.8", "In [the] lord's giving to you");
has("1chr.21.28", "in Dauid's seeing that");
has("2kgdms.15.5", "in man's drawing near to worship him");
has("judg.9.52", "the tower to set it ablaze");
has("4kgdms.19.11", "to anathematize them");
has("2kgdms.7.5", "house of my residing");
has("judg.1.9", "went down to battle");
has("ezek.44.11", "in front of the people to minister to them");
lacks("ps.101.21", "shackled hearing");
has("job.1.16", "Further this speaking");
has("job.39.25", "But trumpet signifying");
has("prov.28.1", "nothing pursuing");
has("prov.3.28", "you being mighty");
has("job.31.25", "my wealth having come to be much");
has("job.41.25", "But he/it having been turned");
has("dan.8.23", "their sins being filled");
has("dan.8.1", "Baltasar reigning");
has("hos.3.4", "not even altar being");
has("zech.11.3", "Voice of wailing shepherds");
lacks("exod.26.31", "fine linen twisted");
has("eccl.9.17", "outcry of exercising authority");
has("prov.22.16", "gives to rich");
has("ezek.39.27", "my turning them back", "and my gathering them");
has("2chr.16.7", "and your not relying upon");
has("1kgdms.30.23", "and guarding us");
has("amos.1.6", "on account of their capturing captivity");
has("1chr.29.19", "and to bring upon end the furnishing");
has("ezek.46.8", "in the [one] heading's entering");
has("2chr.36.5c", "of his withdrawing");
has("amos.4.12", "to call upon your God");
has("ezek.16.59", "to transgress my covenant");
has("2esd.11.6", "to hear prayer of");
has("3kgdms.8.29", "your eyes' being opened into");
has("ezek.29.9", "in place of your saying");
has("ezek.20.12", "of their knowing");
has("jer.2.7", "of your eating");
has("eccl.1.13", "I gave my heart to seek out");

// Round 8 regressions, fixed in round 9
has("deut.13.5", "to lead you astray");
lacks("deut.13.5", "you to wander");
has("isa.17.3", "of Ephraim's taking refuge");
has("isa.38.12", "came to be of spinner drawing near");
has("2kgdms.6.16", "it came to be the ark arriving");

// Round 9: negation, μή, questions
has("isa.26.14", "not even physicians will set up at all");
has("isa.27.11", "not even the [one] having formed them will have mercy on at all");
has("jer.31.40", "he/she/it will no longer fail at all");
has("hos.2.10", "no one will take her out at all");
has("exod.9.33", "did not drip any longer");
has("hos.2.17", "will not remember at all any longer");
has("ezek.18.17", "interest not even increment he/she/it did not take");
has("job.41.26", "nothing they will do at all");
has("job.12.6", "let no one rely");
has("jer.24.6", "I will not take them down at all");
has("hos.14.3", "we will no longer say at all");
has("2chr.32.7", "do not be terrified");
has("ps.77.22", "nor did they hope");
has("isa.42.25", "nor put upon soul");
has("prov.31.5", "having drunk they may not forget");
has("dan.3.16", "we do not have need");
has("3kgdms.22.18", "Did I not say to you, This does not prophesy");
has("judg.8.19", "I would not have killed you");
has("prov.24.17", "do not gloat over him");
has("eccl.10.4", "do not forgive");
has("deut.18.22", "and it does not come to be");
has("job.34.9", "For do not say");
has("prov.5.7", "do not make invalid my words");
has("prov.5.20", "Do not be much");
has("eccl.7.10", "Do not say, What came to be");
has("prov.6.20", "and do not thrust away");
has("judg.13.4", "and do not drink wine");
has("deut.4.9", "lest you forget");
has("exod.5.5", "therefore let us not rest");
has("prov.1.10", "let not ungodly men wander you");
has("job.6.9", "let him/her/it not slay me");
has("4kgdms.6.27", "May [the] lord not save you");
has("ps.6.2", "to your fury do not reprove me, nor with your wrath discipline me");
has("ps.82.13", "said, Let us inherit");
has("esth.8.12x", "according to these does not do");
has("exod.27.20", "And you, direct");
lacks("2esd.12.17", "You, see");
has("4kgdms.5.26", "Did my heart not go with you");
has("4kgdms.5.12", "[Is] not good Abana", "Having gone will I not bathe");
has("zech.7.6", "do you not eat");
has("ezek.23.43", "In these do they not commit adultery");
has("3kgdms.1.13", "did you not swear");
has("gen.4.7", "did you not sin?");
has("ezek.23.36", "will you not judge Oola");
has("4kgdms.15.36", "[are] not these written");
has("ps.59.12", "[Are] not you, God");
has("3kgdms.11.41", "behold have these not been written");
has("ezek.18.25", "does my way not steer? Does your way not steer?");
has("mal.3.8", "Will human supplant God?");
has("job.31.26", "Or do we not see");
has("job.35.2", "Who are you that");
has("exod.4.1", "they will say that, God has not appeared");
has("1kgdms.6.6", "When he/she/it mocked them, did they not send");
has("jer.18.20", "Is he/she/it paid back");
has("ezek.22.14", "Will your hands hold");
has("dan.6.12", "but if not,");
has("exod.10.26", "we do not know what we may serve");
has("gen.44.16", "or what shall we speak");
has("2esd.12.19", "What [is] this utterance you do?");
has("isa.22.1", "What came to be to you");
has("2esd.12.3", "Because of what will it not");
has("nah.3.19", "upon whom did your wickedness not come over");
has("isa.6.8", "Whom shall I send");
has("dan.12.8", "what [is] the untying");
has("jonah.1.8", "out of what sort of country");
has("job.38.19", "to what sort of earth");
has("ps.29.10", "What benefit [is] in my blood");
has("esth.6.4", "Who [is] in the court?");

// Round 10: case helpers, comparatives, improper prepositions
has("gen.19.20", "near my taking refuge there");
has("deut.6.14", "the nations all around you");
has("exod.7.24", "round about the river");
has("ps.104.19", "Up to his word's coming");
has("prov.5.4", "more bitter than gall", "more than two-mouthed knife");
has("prov.16.16", "more preferable than gold");
has("job.13.2", "I am than you");
has("ezek.28.3", "wiser than Daniel");
has("isa.17.3", "better than the sons of Israel and than their glory");
has("ezek.41.7", "the higher of the sides");
has("gen.24.2", "the older of his house");
lacks("lev.16.2", "inner than");
has("prov.21.9", "Better to dwell upon open-air corner than in whitewashed");
has("num.13.18", "stronger or weak");
has("jonah.4.11", "right of them or left");
has("ezek.1.2", "On fifth of the month");
has("ezek.26.1", "on one of the month");
has("esth.3.12", "in month first");
has("isa.49.8", "In acceptable season");
has("prov.3.19", "God by the wisdom", "by prudence");
has("ezek.27.28", "with fear will fear");
has("ps.50.6", "To you alone I sinned");
has("exod.5.6", "the taskmasters of the people and the scribes");
has("job.9.19", "who his/its decision will withstand");
has("ps.77.36", "and with their tongue they lied to him");
has("prov.21.6", "with tongue false");
has("amos.7.17", "in unclean earth");
has("jonah.4.8", "spirit of burning heat scorching");
has("isa.16.14", "In three years");
has("dan.1.21", "until the first year");
has("hab.3.18", "upon God my savior");
has("2esd.21.1", "in Ierousalem, holy city");
has("esth.1.2", "in Sousa the city");
has("1chr.16.39", "in Bama the [one] in Gabaon");
has("isa.9.12", "with the whole mouth");
has("2esd.4.20", "over the whole evening");
has("isa.57.6", "and to those you poured out");
has("1chr.16.5", "in instruments, nablai, kinyrai");
has("2esd.14.14", "your brothers, your sons, your daughters");
has("2esd.14.22", "in [the] midst of Ierousalem");
has("ezek.5.8", "in [the] midst of you");
has("ps.104.8", "into the age his covenant");
has("ps.9.19", "the endurance of the needy");
has("ps.131.1", "Remember, lord, Dauid");
has("ps.1.2", "by day and by night");
has("dan.9.6", "your servants the prophets");
has("ezek.1.13", "coals of fire burning");
has("dan.3.6", "in the hour itself");
has("2chr.15.3", "in not genuine God");
has("3kgdms.9.11", "in the earth Galilaia");
has("2chr.31.13", "through Chonenias and Semeei his brother");
lacks("gen.27.20", "said Isaak his father");
lacks("judg.17.7", "Bethleem clan");
lacks("ps.105.10", "hands hating");
lacks("esth.9.1", "month thirteenth");

// Round 11: noun-phrase order and articles
has("1kgdms.30.27", "and to the [ones] in Rhama");
has("job.41.2", "but with bracelet you will bore through");
has("zech.1.1", "Zacharias the son of Barachias");
lacks("zech.1.1", "the of");
has("esth.2.8", "when the ordinance of the king was heard");
has("esth.9.20", "in the kingdom of Artaxerxes");
has("ps.46.3", "[the] lord Most high [is] fearful");
has("isa.65.8", "on account of this I will not destroy");
has("jer.5.19", "On account of what did the lord our God do");
has("prov.6.6", "come to be wiser than that");
has("job.6.3", "she will be heavier than coastal sand");
has("ezek.27.17", "in sale of grain");
has("ezek.31.18", "into deepness of earth");
has("deut.6.3", "in order that it may be well to you");
has("deut.6.18", "so that it may come to be well to you");
has("deut.6.24", "so that it may be well to us");
has("joel.2.1", "in my holy mountain");
has("mic.1.2", "out of his holy house");
has("1chr.7.4", "according to their paternal houses");
has("zech.1.4", "from your evil ways and from your evil practices");
lacks("ps.73.19", "needy souls");
has("1chr.15.27", "of the songs of the [ones] singing");
has("exod.3.3", "I will see this great vision");
has("exod.11.8", "all these your servants");
has("1kgdms.17.11", "these utterances of Phylistieim");
has("ezek.14.18", "these three men in");
has("judg.20.44", "all these men of power");
has("judg.6.13", "into what did these bad find us");
has("ezek.4.9", "into one earthen vessel");
has("ezek.28.14", "in holy mountain of God");
has("ezek.6.13", "upon every high heap");
has("zech.1.8", "red and dapple-gray and many-colored and white horses");
has("ezek.20.47", "green tree and every dry tree");
has("dan.7.7", "fourth fearful beast");
has("1chr.2.26", "And other woman was to Ieremeel");
has("2chr.13.21", "took to himself fourteen women", "twenty two sons and sixteen daughters");
has("4kgdms.15.1", "In twentieth and seventh year");
has("deut.1.3", "in the eleventh month on one of the month");
has("gen.40.12", "The three stems are three days");
has("exod.27.18", "and width fifty upon fifty");
has("lam.4.2", "how were they reckoned into earthen containers");
lacks("lev.19.32", "gray-haired face");
lacks("job.14.1", "born mortal");
has("1kgdms.17.11", "Saoul and all Israel");
has("num.16.19", "all his gathering");
has("deut.9.14", "great and strong and many nation");
has("isa.17.13", "much water many nations");
// a singular ὅσος is "as much as", the plural "as many as" (#277)
has("isa.26.20", "small as much as as much as");
has("prov.6.26", "harlot as much as");
has("gen.1.31", "all the as many as");

// Round 12: verb English. ποιέω "do" or "make" by its object (owner,
// 2026-12-02): a deed, a neuter pronoun standing alone, no object; a thing
// made, a person, a relative's or αὐτός's noun.
has("gen.3.13", "What [is] this you did?");
has("gen.6.22", "And Noe did all as many as", "so he/she/it did.");
has("1kgdms.15.19", "you did the evil in sight of");
has("gen.1.1", "God made the heaven and the earth");
has("deut.26.16", "you will do them out of your whole heart");
has("3kgdms.7.40", "all the works which he/she/it did");
has("4kgdms.24.13", "all the golden articles which Salomon king of Israel made");
has("lev.14.30", "he/she/it will make one of the turtledoves");
has("lev.9.7", "make the [thing] concerning your sin");
has("num.9.4", "to make the pascha");
has("isa.40.23", "the earth as nothing he/she/it made");
has("gen.32.9", "well I will do you");
has("exod.12.16", "every servile work you will not do");
has("gen.4.10", "What did you do?");
lacks("ps.10.3", "did do");
// R12.1: an object pronoun after the first word of a multi-word gloss
has("job.29.10", "called me happy");
has("2chr.33.13", "turned him again");
has("mal.3.12", "will call you happy");
has("exod.32.12", "to utterly consume them");
lacks("nah.1.7", "being him wary");
// a stranded preposition dropped with no object: "have mercy."
has("ezek.5.11", "I will not have mercy.");
has("dan.9.17", "listen to, master,");
has("prov.17.5", "will be had mercy on");
// R12.4 voice
has("ps.44.1", "the [ones] about to be altered");
has("4kgdms.6.5", "and it hidden.");
has("ps.106.2", "redeemed by [the] lord");
has("amos.9.12", "my name has been called upon");
has("isa.14.4", "has reposed");
has("ps.82.5", "will not be remembered at all");
lacks("hos.8.13", "be remembered");
// R12.5 mood
has("ezek.36.27", "my decisions you may guard and you may do");
has("deut.6.18", "and you may go in and you may inherit");
has("job.6.3", "as it is likely");
has("prov.9.12", "alone you will draw bad");
has("lev.17.5", "as many as ever they will slaughter");
has("2esd.10.8", "ever does not come");
has("gen.24.5", "Perhaps ever the woman does not wish");
has("gen.3.22", "lest ever");
// a participle keeps the object fronted between it and its article
has("exod.22.6", "the [one] having kindled the fire will make good.");

// Round 12b: ὅτι "because" or "that" by rule (owner, 2026-12-02): "that"
// after a verb of saying, knowing, seeing, hearing or swearing, an oath, a
// question, γνωστὸν ἔστω, before speech; "because" for a reason after a
// clause, opening a sentence or verse, or after a command with its object.
has("gen.3.14", "Because you did this");
has("ps.106.1", "Acknowledge the lord, because kindhearted, because into the age");
has("3kgdms.22.37", "Because the king has died");
has("1kgdms.3.5", "Behold I, because you have called me");
has("lam.1.9", "See, lord, my humiliation, because enemy");
has("4kgdms.18.32", "do not hear Hezekias, because he deceives you");
has("gen.1.4", "God saw the light that good");
has("lam.1.20", "See, lord, that I am afflicted");
has("gen.12.13", "say that, I am his sister");
has("gen.12.18", "What [is] this you did to me, that you did not report to me that she is");
has("deut.4.3", "did to Beelphegor, that every human");
has("1kgdms.14.44", "these may he/she/it add, that by death");
has("jer.49.13", "I swore, [the] lord says, that into");
has("2esd.4.12", "Known let it be to the king that");
has("1kgdms.25.30", "And he/she/it will be that [the] lord");
has("2kgdms.18.19", "to the king that [the] lord judged");
has("ezek.15.5", "Not that if");
lacks("2kgdms.12.6", "because because");
// #224: a negated εἰμί with an articular participle after it, past a καί-join
// and with the participle's own dative
has("gen.41.8", "[there] was not the [one] reporting it to Pharao");
has("gen.41.24", "[there] was not the [one] reporting to me");
has("isa.41.12", "[there] will not be the [ones] battling against you");
// #224: article + reflexive genitive + noun; article + substantival genitive adjective + noun
has("prov.17.18", "of the friends of himself");
has("job.5.8", "the master of all");
// #224: a participle subject takes its object along past the verb's own prepositional phrase
has("ps.9.11", "let the [ones] knowing your name hope upon you");
// #224: a negated εἰμί with its anarthrous noun after it is existential past a καί-join
has("judg.19.1", "and [there] was not king in Israel");
has("deut.32.28", "and [there] is not in them expertise");
// #224: Καὶ ἐγένετο + a person noun opening a later sentence of the verse
has("judg.19.1", "And [there] came to be man Leuites");
// #224: an anarthrous participle opening its clause before a negated εἰμί is its subject
has("hos.13.4", "and saving [one] is not besides me");
has("song.4.2", "and being childless [one] is not in them");
has("mic.5.12", "and uttering [ones] will not be in you");
lacks("lam.5.8", "he is not redeeming");
// #224 (Esther's additions): an article before a genitive phrase agrees with
// its noun after it (neuter τοῦ, τῷ), and the noun's adjectives move with it;
// a participle after its genitive article is the genitive
has("esth.8.12j", "of the blood of the Persai");
has("esth.8.12m", "with all the nation of these");
has(
  "esth.8.12f",
  "the false fraud of the malignity",
  "the harmless fair-mindedness of the [ones] prevailing"
);
// #224: a neuter relative before εἰμί, γίνομαι or a passive is its subject
has("exod.34.10", "which have not come to be in all the earth");
has("esth.10.3f", "which have not come to be");
has("1kgdms.30.17", "lads who were having mounted");
has("eccl.3.22", "if not which the human will be gladdened");
// #224: a first or second person pronoun object between article and participle
has("prov.1.33", "the [one] hearing of me");
has("job.41.11", "the [one] having withstood to me");
has("esth.8.12w", "to the [ones] plotting against");
// #224 (Daniel, from #82): a genitive pronoun right before a verb whose
// genitive is its object (genitive "") takes no "of"
has("dan.4.27", "Him/it beg concerning");
has("jer.4.17", "because me you neglected");
// #224: ἵνα/ὅπως μή past a prepositional phrase: the negation is the verb's
has("dan.6.17", "in order that from them Daniel may not be lifted");
// #224: after an impersonal συμβαίνω the accusative is the infinitive's subject
has("dan.2.1", "it befell into visions and dreams the king to fall in");
// #224: article + participle + its pronoun + the article's noun: the noun
// and its genitive first, then the participle with its pronoun
has("dan.3.46", "the underlings of the king throwing them in did not pause");
has(
  "1chr.28.19",
  "according to the intelligence of the carrying out of the model having accrued to him"
);
lacks("jer.5.24", "the rain");
// #224: ἔτι + a genitive subject + a prepositional phrase + its participle;
// a genitive absolute after a nominative participle
has("dan.4.31", "Further the word being in the mouth of the king");
has("job.6.17", "having melted warmth having come to be");
// #224: ἐν μέσῳ + a dative article and noun: "in [the] midst [of] the ..."
has("dan.3.25", "in [the] midst [of] the fire");
has("gen.2.9", "in [the] midst [of] the paradise");
// #224: a nominative participle past a comma gives its gender to the verb after
has("esth.5.1b", "having called upon the watcher of all God and savior, she took along");
has("gen.48.1", "Manasse and Ephraim, he came");
// #224: the intensive αὐτός after a preposition, before article + time noun
has("dan.12.8", "beside the season itself");
// #224: a negated εἰμί, a prepositional phrase, then an anarthrous participle
// or adjective ending its stretch: existential, also past a καί-join
has("ps.104.37", "and [there] was not in their tribes being weak");
has("deut.7.14", "[there] will not be in you infertile not even barren");
has("1kgdms.9.2", "[there] was not in sons of Israel good beyond him");
// #224: an articular infinitive's subject: an indeclinable name before a
// declined accusative name; a person before a genitive or περί after a verb
// taking the genitive, whose genitive participle and pronoun are its object
has("esth.5.9", "in Haman's seeing Mardochaios the Ioudaios in the court");
has("esth.6.4", "in the king's inquiring concerning the benevolence");
has("dan.3.91", "in the king's hearing them hymning");
// #224: a date: a feminine one before τοῦ + a month's indeclinable name
has("esth.1.1a", "reigning on the one of Neisa");
has("esth.9.15", "on the fourteenth of Adar");
// #224: article + genitive (reflexive, or genitives joined by καί) + an
// adjective with no noun: "[things]"/"[ones]", the article of the adjective's gender
has("esth.8.12s", "to use the lawful [things] of themselves");
has("esth.1.3", "to the glorious [ones] of Persai and of Medoi");
lacks("prov.17.18", "friends [ones]");
lacks("esth.3.13b", "waveless [ones]");
// #224: an articular prepositional phrase in a subject, past its moved possessive
has("dan.11.16", "all the [things] in his hands will be accomplished");
// #224: a participle subject leaves the verb a prepositional phrase whose noun a relative takes up
has("dan.3.3", "the [ones] enlisted stood opposite the image which");
// #224: the intensive αὐτός after ἐν, before article + a singular noun
has("esth.9.6", "in the city itself");
has("dan.5.2", "in them to his comrades");
// #224: article + adjective + possessive + noun: the possessive takes the article's place
has("exod.15.6", "; your right hand, lord,");
has("esth.8.12v", "in your eponymous feasts");
// #224: an adjective + πᾶς + their noun: πᾶς first (past the adjective's article),
// the adjective of the noun's gender; not a predicate opening its clause
has("esth.1.1h", "And every righteous nation was troubled");
has("exod.29.12", "but all the remaining blood");
has("deut.27.26", "Cursed [is] every human");
// #224: article + prepositional phrase (+ participle) + the article's noun
has("esth.3.13d", "in all the tribes according to the inhabited earth");
has("esth.3.13d", "the joint rule being gone straight by us blamelessly");
has("esth.8.12q", "of the letters having been sent by Haman of Hamadathes");
has("esth.8.12o", "the Ioudaioi handed over by the thrice-guilty into obliteration");
has("dan.7.27", "of all the kingdoms under the heaven");
has("isa.29.18", "the eyes of blind in the mist");
has("1kgdms.6.15", "the golden articles upon it,");
has("esth.4.17h", "your inheritance out of beginning");
lacks("3kgdms.11.23", "Souba in Rhaemmaaer");
lacks("job.1.3", "the easts from sun");
lacks("lev.16.12", "of the [one] facing");
// #224: article + adjective + a nominative adjective with no noun after: one subject
has("dan.8.13", "and the other holy said to the phelmouni");
has("gen.2.25", "And the two were naked");
// #224: an articular participle after a comma is "the [one]"; a name's
// apposition with its moved attributive moves with the name as subject
has("dan.12.1", "Michael the great angel will pass by, the [one] having stood");
has("4kgdms.22.8", "And Chelkeias the great priest said");
// #224: δυσί of every gender; a demonstrative past a first or second person dative
has("exod.4.9", "to these two signs");
has("exod.12.14", "And this day will be to you memorial");
// #224: a neuter predicate read as accusative; a predicate first before an
// articular neuter or a common noun before a moved demonstrative
has("gen.2.12", "But the gold of that land [is] good");
lacks("isa.3.22", "[are]");
has("gen.3.6", "that good [is] the tree for eating");
has("exod.12.27", "Sacrifice [is] this pascha to [the] lord");
has("4kgdms.23.22", "this pascha did not come to be");
// #224: a copula's subject with its relative clause; not a nominative that
// may be the relative verb's own subject
has("exod.4.9", "the water which ever you take from the river will be blood");
has("gen.5.5", "all the days of Adam which he/she/it lived came to be");
has("exod.16.23", "the utterance which [the] lord spoke");
// #224: a genitive inside a subject of members joined by καί; ἀφ’ ἧς ἡμέρας
has("exod.10.6", "your houses and the houses of your attendants and all the houses will be filled");
has("isa.7.17", "from which day Ephraim");
lacks("4kgdms.25.14", "ministering");
// #224: a dative of respect after the subject's adjective
has("gen.41.4", "the seven ugly and thin oxen in the fleshes devoured");
has("ps.75.6", "All the unintelligent to the heart were troubled");
// #224: a first or second person accusative after an infinitive, then αὐτός;
// ἤ after an adverbial comparative
has("gen.29.19", "Better me to give her to you than me to give her to other man");
// #224: ἵνα μή reaches a subjunctive joined by καί; not the same first or
// second person verb again
has("exod.23.29", "and the beasts of the earth may [not] come to be many upon you");
has("isa.14.21", "may [not] inherit and may [not] fill full");
lacks("hos.14.2", "[not]");
// #224: λίαν before its adjective, not after a verb or adverb
has("jer.24.3", "very kindhearted, and the evil, very evil,");
has("job.29.5", "I was very wooded");
has("gen.4.5", "grieved Kain very");
has("dan.11.25", "exceedingly very");
// #224: a gerund's subject past its prepositional phrase
has("exod.1.19", "before the midwives' going in to them");
// #224: a predicate adjective before a third person copula whose subject
// moved before it
has("gen.41.32", "because the utterance from God will be true");
has("exod.27.1", "the altar will be squared");
// #224: ἵνα μή reaches a subjunctive joined by καί past a comma
has(
  "2kgdms.15.14",
  "and may [not] thrust out upon us the wickedness and may [not] strike the city"
);
// #66: article + a prepositional phrase whose head is an articular
// infinitive, or + two phrases, + the article's noun
has("2macc.6.20", "because of the fond affection to living");
has("2macc.6.21", "because of the knowledge out of the old times to the man");
has("2macc.6.21", "of the meats from the sacrifice"); // not the τῆς θυσίας genitive
// #66: ἔστιν, not negated, opening its clause + an anarthrous participle
has("sir.19.26", "[There] is [one] doing evil");
has("sir.20.6", "[There] is [one] being silent", "and [there] is [one] being silent");

describe("real verses (data/, no overrides or pins)", () => {
  for (const [ref, ...parts] of HAS) {
    it(`${ref} has ${parts.map((p) => JSON.stringify(p)).join(", ")}`, () => {
      const text = gen(realEnv, ref);
      for (const p of parts) expect(text).toContain(p);
    });
  }
  for (const [ref, ...parts] of LACKS) {
    it(`${ref} lacks ${parts.map((p) => JSON.stringify(p)).join(", ")}`, () => {
      const text = gen(realEnv, ref);
      for (const p of parts) expect(text).not.toContain(p);
    });
  }
  it("shows a question verb with no concordance sense as unknown (job.15.12 threw)", () => {
    const senses = new Map(real.senses);
    senses.delete("τολμάω");
    const e = makeEnv(real.forms, real.nt, senses, real.phrases, new Map(), new Map());
    const [, words] = readGreekTable("data/greek/30-job.tsv").find(([r]) => r === "job.15.12")!;
    expect(english(e, "job.15.12", words)).toContain("your heart {ἐτόλμησεν}?");
  });
  it("renders a relative whose antecedent participle opens the verse (2macc.6.20 threw)", () => {
    const verses = readGreekTable("data/greek/22-2macc.tsv");
    const i = verses.findIndex(([r]) => r === "2macc.6.20");
    expect(english(realEnv, "2macc.6.20", verses[i][1], verses[i - 1][1])).toContain("which");
    // 6:21 reads 6:20 as its verse before
    expect(english(realEnv, "2macc.6.21", verses[i + 1][1], verses[i][1])).toContain("which");
  });
});

describe("override keys (#72 round 0)", () => {
  /** The verse REF of book file STEM rendered with only the overrides given. */
  const withOverrides = (stem: string, ref: string, ...os: WordOverride[]): string => {
    const e = makeEnv(
      real.forms,
      real.nt,
      real.senses,
      real.phrases,
      new Map(os.map((o) => [o.word, o])),
      new Map()
    );
    const [, words] = readGreekTable(`data/greek/${stem}.tsv`).find(([r]) => r === ref)!;
    return english(e, ref, words);
  };
  it("binds a nominative tag override in the subject rules", () => {
    // a neuter after an object pronoun is no second object once tagged nominative
    // (since round 4 the rule itself takes it: καταφάγεταί σε πῦρ)
    expect(withOverrides("41-nah", "nah.3.15")).toContain("There fire will devour you,");
    expect(
      withOverrides("41-nah", "nah.3.15", { word: "nah.3.15#4", tag: "N-NSN", why: "t" })
    ).toContain("There fire will devour you,");
    expect(
      withOverrides("30-job", "job.6.14", { word: "job.6.14#3", tag: "N-NSN", why: "t" })
    ).toContain("Mercy renounced me,");
  });
  it("sets or removes a case helper with helper:", () => {
    expect(withOverrides("02-exod", "exod.11.7")).toContain("growl with its tongue");
    expect(
      withOverrides("02-exod", "exod.11.7", { word: "exod.11.7#10", helper: "to", why: "t" })
    ).toContain("growl to its tongue");
    expect(
      withOverrides("02-exod", "exod.11.7", { word: "exod.11.7#10", helper: "", why: "t" })
    ).toContain("growl its tongue");
  });
  it("keeps an override's subject beside its english, and plural with they", () => {
    expect(
      withOverrides("27-prov", "prov.22.19", {
        word: "prov.22.19#9",
        english: "may make known",
        subject: "he/she/it",
        why: "t",
      })
    ).toContain("and he/she/it may make known to you");
    expect(
      withOverrides("48-jer", "jer.51.18", { word: "jer.51.18#2", subject: "they", why: "t" })
    ).toContain("Vain they are,");
  });
  it("lets a tag override make οὗ before a verb the relative", () => {
    const o: WordOverride = { word: "2esd.6.12#4", lemma: "ὅς", tag: "R-GSM", why: "t" };
    expect(withOverrides("16-2esd", "2esd.6.12")).toContain("God where");
    expect(withOverrides("16-2esd", "2esd.6.12", o)).toContain("God of whom");
  });
  it("reports a supplied word the rendering dropped", () => {
    const [, words] = readGreekTable("data/greek/42-hab.tsv").find(([r]) => r === "hab.3.19")!;
    const check = (o: WordOverride) =>
      droppedSupplied(
        makeEnv(real.forms, real.nt, real.senses, real.phrases, new Map([[o.word, o]]), new Map()),
        "hab.3.19",
        words
      ).map(([kind, at]) => [kind, at]);
    // on θεός inside "The lord God" (a phrase): lost
    expect(check({ word: "hab.3.19#3", after: "[is]", why: "t" })).toEqual([
      ["supplied-dropped", "hab.3.19#3"],
    ]);
    // on the phrase's first word: kept
    expect(check({ word: "hab.3.19#1", after: "[is]", why: "t" })).toEqual([]);
  });
});

describe("the checker's suggested fixes", () => {
  it("are YAML entries that can be pasted into an overrides file", () => {
    const [, words] = readGreekTable("data/greek/01-gen.tsv").find(([r]) => r === "gen.1.5")!;
    const fixes = verseWarnings(real, "gen.1.5", words)
      .map(([, , , detail]) => detail.split("override: ")[1])
      .filter((f) => f !== undefined);
    expect(fixes.length).toBeGreaterThan(0);
    const path = "data/literal/overrides/01-gen.yaml";
    for (const fix of fixes) {
      expect(yamlProblems(path, schemaLine(path, "overrides") + "\n" + fix, "overrides")).toEqual(
        []
      );
    }
  });
});
