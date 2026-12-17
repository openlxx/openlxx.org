import { describe, expect, it } from "vitest";
import { greekPlural, namePlurals, transliterate } from "./names.js";

describe("transliterate", () => {
  it("renders the issue's samples by the approved scheme", () => {
    const samples: Record<string, string> = {
      Μωϋσῆς: "Moyses",
      Μωσῆς: "Moses",
      Ἰησοῦς: "Iesous",
      Ἀβραάμ: "Abraam",
      Ἰερουσαλήμ: "Ierousalem",
      Ἱεροσόλυμα: "Hierosolyma",
      Εὕα: "Heua",
      Ἀδάμ: "Adam",
      Ἰσραήλ: "Israel",
      Δαυείδ: "Daueid",
      Σολομών: "Solomon",
      Ἠσαΐας: "Esaias",
      Χαναάν: "Chanaan",
      Ῥαχήλ: "Rhachel",
      Φαραώ: "Pharao",
      Ἁγγαῖος: "Hangaios",
      Οὐρείας: "Oureias",
      Βαιθθαμέ: "Baiththame",
      Σεπφωρά: "Sepphora",
      Εἱειήλ: "Heieiel",
      Γωυνί: "Goyni",
      Ἀγχούς: "Anchous",
      Ῥεβέκκα: "Rhebekka",
      Ναβουχοδονοσόρ: "Nabouchodonosor",
      "Βαλτασάρ (II)": "Baltasar",
    };
    for (const [greek, latin] of Object.entries(samples))
      expect(transliterate(greek), greek).toBe(latin);
  });

  it("names the letter it has no rule for", () => {
    expect(() => transliterate("Ἀβ-")).toThrow(/no rule for "-" in Ἀβ-/);
  });
});

describe("greekPlural", () => {
  it("declines the gentilics", () => {
    expect(greekPlural("Χαναναῖος")).toBe("Χαναναιοι");
    expect(greekPlural("Ἰσραηλίτης")).toBe("Ισραηλιται");
    expect(greekPlural("Μωαβῖτις")).toBe("Μωαβιτιδες");
    expect(greekPlural("Κιτιεύς")).toBe("Κιτιεις");
    expect(greekPlural("Ἀράβισσα")).toBe("Αραβισσαι");
    expect(greekPlural("Αἰθίοψ")).toBe("Αἰθίοπες");
    expect(greekPlural("Ἀμραμείς")).toBe(false);
    expect(greekPlural("Σαβαείμ")).toBe(false);
  });

  it("allows the singular for an indeclinable or plural lemma", () => {
    expect(namePlurals("Χαναναῖος")).toEqual(["Chananaioi", "Chananaios"]);
    expect(namePlurals("Φυλιστιείμ")).toEqual(["Phylistieim"]);
    expect(namePlurals("Ἕλλην")).toEqual(["Hellenes", "Hellen"]);
    expect(namePlurals("Θρᾷξ")).toEqual(["Thrakes", "Thrax"]);
    expect(namePlurals("Φρύξ")).toEqual(["Phryges", "Phryx"]);
  });
});
