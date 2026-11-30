import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { koineAudioName, koineEspeak, koineIpa, koineKey, koineLemma } from "./koine.js";

const ipa = (...ss: string[]) => ss.map(koineIpa);

describe("koine sound rules", () => {
  it("vowels: length lost, αι ɛ, ει i, η e, οι υ y, ου u, iota subscript silent", () => {
    expect(ipa("θεός", "ἡμέρα", "χείρ", "ποιέω", "οὐρανός", "ᾄδω", "καί")).toEqual([
      "θɛˈos",
      "eˈmɛra",
      "xir",
      "pyˈɛo",
      "uraˈnos",
      "ˈaðo",
      "kɛ",
    ]);
  });

  it("αυ ευ: v, f before a voiceless consonant; a breathing or accent on the first vowel, or a diaeresis on the second, splits the pair", () => {
    expect(ipa("αὐτός", "εὐλογέω", "πνεῦμα", "εὐχαριστέω", "ἀυτμή", "προΐστημι", "Μωυσῆς")).toEqual(
      ["afˈtos", "ɛvloˈʝɛo", "ˈpnɛvma", "ɛfxariˈstɛo", "ayˈtme", "proˈistemi", "moyˈses"]
    );
  });

  it("consonants: fricatives, γ ʝ before a front vowel, γ + velar ŋ, σ z before a voiced consonant, doubled consonants once, no h", () => {
    expect(
      ipa(
        "ἄγγελος",
        "ἐγκαταλείπω",
        "γῆ",
        "κόσμος",
        "θάλασσα",
        "ψυχή",
        "ἐχθρός",
        "λαμβάνω",
        "Ἰσραήλ",
        "υἱός"
      )
    ).toEqual([
      "ˈaŋgɛlos",
      "ɛŋkataˈlipo",
      "ʝe",
      "ˈkozmos",
      "ˈθalasa",
      "psyˈxe",
      "ɛxˈθros",
      "lamˈvano",
      "izraˈel",
      "yiˈos",
    ]);
  });

  it("an unaccented word of several syllables is stressed on its last", () => {
    expect(koineIpa("Αβρααμ")).toBe("avraˈam");
  });

  it("a second accent thrown back by an enclitic is not a second stress", () => {
    expect(ipa("σπέρματός", "ἄνθρωπός")).toEqual(["ˈspɛrmatos", "ˈanθropos"]);
  });

  it("word forms", () => {
    expect(ipa("κήτη", "ἐποίησεν", "καὶ")).toEqual(["ˈkete", "ɛˈpyesɛn", "kɛ"]);
  });
});

describe("keys and file names", () => {
  it("homonym numbers and optional endings are not said; numerals are not words", () => {
    expect(["μήν (II)", "ἔξεστι(ν)", "σνʹ", "μαράνα θᾶ"].map(koineLemma)).toEqual([
      "μήν",
      "ἔξεστι",
      null,
      "μαράνα θᾶ",
    ]);
    expect(koineIpa("μαράνα θᾶ")).toBe("maˈrana θa");
  });

  it("printed words and lemmas meet: lowercase, grave as acute, σ for ς, no elision mark", () => {
    expect(["Θεὸς", "θεός", "κατ’", "ΕΝ", "μήν (II)", "σνʹ"].map(koineKey)).toEqual([
      "θεόσ",
      "θεόσ",
      "κατ",
      "εν",
      "μήν",
      null,
    ]);
  });

  it("espeak-ng phonemes for the grc voice: a one-syllable word is marked stressed", () => {
    expect(["ἀρχή", "ἄνθρωπος", "γῆ", "εὐφραίνω"].map(koineEspeak)).toEqual([
      "ar'xe",
      "'anTropos",
      "'je",
      "E'frEno",
    ]);
  });

  it("file names: the key in ASCII, every mark kept apart", () => {
    expect(
      ["ἀρχή", "Ἰσραήλ", "μήν (I)", "μήν (II)", "μαράνα θᾶ", "σνʹ", "θεὸς", "Θεός"].map(
        koineAudioName
      )
    ).toEqual([
      "a1rxh3.mp3",
      "i1srah3l.mp3",
      "mh3n.mp3",
      "mh3n.mp3",
      "mara3na-qa5.mp3",
      null,
      "qeo3s.mp3",
      "qeo3s.mp3",
    ]);
    expect(koineAudioName("ἄρχω")).not.toBe(koineAudioName("ἀρχῶ"));
  });
});

// The Guile original made data/audio/words.tsv (audio, spelling, espeak, ipa,
// settings) for every Septuagint spelling; the port must give the same.
describe("parity with the Guile original", () => {
  const rows = readFileSync(new URL("../../data/audio/words.tsv", import.meta.url), "utf8")
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((l) => l.split("\t"));

  it("has the spellings to check", () => {
    expect(rows.length).toBeGreaterThan(40000);
  });

  it("gives the same IPA, espeak phonemes and file name for every spelling", () => {
    const wrong = rows
      .map(([audio, spelling, espeak, ipaText]) => ({
        spelling,
        want: [audio, espeak, ipaText],
        got: [koineAudioName(spelling), koineEspeak(spelling), koineIpa(spelling)],
      }))
      .filter((r) => r.got.some((g, k) => g !== r.want[k]));
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});
