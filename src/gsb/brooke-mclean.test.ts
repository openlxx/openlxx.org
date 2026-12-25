import { describe, expect, it } from "vitest";
import { bmCli, bmRows, bmStem } from "./brooke-mclean-cli.js";
import {
  BM_APPARATUS,
  BM_B_ALONE,
  bmBAlone,
  bmBAloneReport,
  BM_BOOKS,
  bmManuscript,
  expandWitnesses,
  parseBmLeaf,
  readBmLeaves,
  splitSigla,
  wholeWitnesses,
} from "./brooke-mclean.js";
import { readText } from "./core.js";
import type { ApparatusRow } from "./witnesses.js";
import { ROWS_HEADER } from "./swete-apparatus.js";

const W = expandWitnesses("AMNa-km-ya₂b₂e₂");

describe("Brooke–McLean's apparatus (#219)", () => {
  it("expands the leaf's witnesses and a note's sigla", () => {
    expect(W).toEqual([..."AMNabcdefghijkmnopqrstuvwxy", "a₂", "b₂", "e₂"]);
    expect(expandWitnesses("AMN(Δ₁₀)a-xa₂b₂e₂").slice(0, 4)).toEqual(["A", "M", "N", "Δ₁₀"]);
    // extant on the whole page: those in parentheses left out (#217)
    expect(wholeWitnesses("A(M)Na-i(m)n-qst(v)w-c₂e₂")).toEqual([
      ..."ANabcdefghinopqstwxyz",
      "a₂",
      "b₂",
      "c₂",
      "e₂",
    ]);
    // Judges prints b′ and italic 𝑏 on the line, and ranges from 𝑏 (`a𝑏-e`)
    expect(expandWitnesses("AKMNa(b′)𝑏-e(f)g-i")).toEqual(
      "A K M N a b′ 𝑏 c d e f g h i".split(" ")
    );
    expect(splitSigla("MNdefh-kmpr-vyb₂", W)).toEqual(
      "M N d e f h i j k m p r s t u v y b₂".split(" ")
    );
    // a range to a second-alphabet minuscule, through the leaf's witnesses
    expect(splitSigla("x-b₂", W)).toEqual(["x", "y", "a₂", "b₂"]);
    expect(splitSigla("18.70.128", W)).toEqual(["18", "70", "128"]);
    expect(splitSigla("a𝑏*gnqwxa₂e₂", W)).toEqual(["a", "𝑏*", "g", "n", "q", "w", "x", "a₂", "e₂"]);
    expect(["a₂ᵃ?", "b′", "N*", "125", "Δ₁₀", "rell"].map(bmManuscript)).toEqual([
      "a₂",
      "b′",
      "N",
      "125",
      "Δ₁₀",
      "rell",
    ]);
  });

  it("reads notes: lemma, readings, sigla, Holmes–Parsons citations and remarks", () => {
    const leaf = parseBmLeaf(
      [
        "# p4oldtestamentin01broouoft leaf 0241 (printed page 887)",
        "# witnesses AMNa-km-ya₂b₂e₂",
        "1:1 βαιθλεεμ B] βιθλεεμ 𝑏cknr : βηθλεεμ AMN rell : ⟨βηθλαιεμ 131⟩ | om της hqᵃ? | {λιμὸς} λοιμος dnv | τη δευτερα ρουθ periere in r",
      ].join("\n")
    );
    expect(leaf.file.problems).toEqual([]);
    const [bethlehem, omit, ours, remark] = leaf.file.lines[0].notes;
    expect(bethlehem.lemma).toEqual(["βαιθλεεμ"]);
    expect(bethlehem.lemmaWitnesses).toEqual(["B"]);
    expect(bethlehem.readings.map((r) => [r.words, r.witnesses, r.marks])).toEqual([
      [["βιθλεεμ"], ["𝑏", "c", "k", "n", "r"], []],
      [["βηθλεεμ"], ["A", "M", "N", "rell"], []],
      [["βηθλαιεμ"], ["131"], ["⟨HP⟩"]],
    ]);
    expect([omit.lemma, omit.readings[0].op, omit.readings[0].witnesses]).toEqual([
      ["της"],
      "om",
      ["h", "qᵃ?"],
    ]);
    expect([ours.ours, ours.lemma]).toEqual([true, ["λιμὸς"]]);
    // a Latin word of siglum letters (`in`) is no witness
    expect([remark.lemma, remark.readings[0].witnesses, remark.readings[0].marks]).toEqual([
      ["τη", "δευτερα", "ρουθ"],
      ["r"],
      ["periere", "in"],
    ]);
    expect(parseBmLeaf("1:1 om και q").file.problems).toEqual([
      "no `# <scan> leaf LLLL (printed page N)` header line",
      "no `# witnesses` line (the Greek sigla printed above the notes)",
    ]);
  });

  it("reads Kingdoms' sigla: the second alphabet, italic 𝑖, Latin words and lettered verses", () => {
    expect(expandWitnesses("(A)MNa-jl-qstv-c₂e₂")).toEqual([
      ..."AMNabcdefghijlmnopqstvwxyz",
      "a₂",
      "b₂",
      "c₂",
      "e₂",
    ]);
    expect(splitSigla("v-b₂", ["v"])).toEqual(["v", "w", "x", "y", "z", "a₂", "b₂"]);
    const leaf = parseBmLeaf(
      [
        "# p2oldtestamentingr02broouoft leaf 0020 (printed page 206)",
        "# witnesses ANa-jl-qstv-c₂e₂",
        "2:35a λαου] pr του fin : om 𝑖x | om και hab mg c₂ | ο ex corr oᵃ | om αυτου Adpqt ⟨74 (om του)⟩ | {θυσίας} θυσια ex",
        "6:13-7:1 om h | κυριος] θεος y",
      ].join("\n")
    );
    expect(leaf.file.problems).toEqual([]);
    const [fin, hab, corr, hp, ex] = leaf.file.lines[0].notes;
    // a reading's last run is sigla even when it spells Latin (`fin`, `ex`)
    expect(fin.readings.map((r) => r.witnesses)).toEqual([
      ["f", "i", "n"],
      ["𝑖", "x"],
    ]);
    expect(ex.readings[0].witnesses).toEqual(["e", "x"]);
    // out-of-order letters (`hab`) and a listed word before the run (`corr`) are Latin
    expect([hab.readings[0].witnesses, hab.readings[0].marks]).toEqual([["c₂"], ["hab", "mg"]]);
    expect(corr.readings[0].witnesses).toEqual(["oᵃ"]);
    expect(hp.readings[0].witnesses).toEqual(["A", "d", "p", "q", "t", "74"]);
    expect(leaf.file.lines.map((l) => l.ref)).toEqual(["2:35a", "6:13-7:1"]);
    // a minuscule not extant on the leaf is named
    expect(
      parseBmLeaf("# s leaf 1 (printed page 1)\n# witnesses Aa-c\n1:1 om και d").file.problems
    ).toEqual(["line 1: minuscules not in # witnesses: d"]);
  });

  it("keeps a fragment's restored letters inside a word (`ι̅[ηλ] Z`)", () => {
    const leaf = parseBmLeaf(
      "# s leaf 231 (printed page 877)\n# witnesses AGMNZa-b₂\n20:14 βενιαμειν] βενιαμην 𝑏 : ι̅[ηλ] Z | ανηρ ισραηλ] [ο] ανηρ Z"
    );
    expect(leaf.file.problems).toEqual([]);
    const [a, b] = leaf.file.lines[0].notes;
    expect([a.lemma, a.readings.map((r) => r.words)]).toEqual([
      ["βενιαμειν"],
      [["βενιαμην"], ["ι̅[ηλ]"]],
    ]);
    expect([b.lemma, b.readings[0].words]).toEqual([
      ["ανηρ", "ισραηλ"],
      ["[ο]", "ανηρ"],
    ]);
  });

  it("ends an omitted lemma before a run that starts with a numbered fragment (Δ₉)", () => {
    const leaf = parseBmLeaf(
      "# s leaf 157 (printed page 803)\n# witnesses AMN(Δ₉)a-b₂\n5:10 om καθημενοι επι κριτηριου Δ₉m"
    );
    expect(leaf.file.problems).toEqual([]);
    const [om] = leaf.file.lines[0].notes;
    expect([om.lemma, om.readings[0].witnesses]).toEqual([
      ["καθημενοι", "επι", "κριτηριου"],
      ["Δ₉", "m"],
    ]);
  });

  it("reads Genesis' italic 𝐷 (Grabe's collation) as D, its hands kept", () => {
    expect(expandWitnesses("(𝐷)E(U₂)ab")).toEqual(["D", "E", "U₂", "a", "b"]);
    expect(wholeWitnesses("A(𝐷)Mab")).toEqual(["A", "M", "a", "b"]);
    expect(["𝐷", "𝐷ˢⁱˡ", "𝐷*", "Dᵃ"].map(bmManuscript)).toEqual(["D", "D", "D", "D"]);
    const leaf = parseBmLeaf(
      "# s leaf 22 (printed page 6)\n# witnesses (𝐷)EMa-c\n3:3 om των 𝐷(uid) | καρπου] pr του A𝐷ˢⁱˡa-c"
    );
    expect(leaf.file.problems).toEqual([]);
    expect(leaf.file.lines[0].notes.map((n) => n.readings[0].witnesses)).toEqual([
      ["𝐷"],
      ["A", "𝐷ˢⁱˡ", "a", "b", "c"],
    ]);
  });

  it("gives Origen's sign to the manuscript that has it, not to the run it stands in", () => {
    const read = (notes: string) =>
      parseBmLeaf(`# s leaf 1 (printed page 1)\n# witnesses GMa-cjvc₂\n1:1 ${notes}`).file;
    const readings = (notes: string) =>
      read(notes).lines[0].notes[0].readings.map((r) => [r.op, r.words, r.witnesses, r.marks]);
    expect(readings("αυτου] + μου aG(sub ※)bc(mg)")).toEqual([
      ["+", ["μου"], ["a", "b", "c"], ["(mg)"]],
      ["+", ["μου"], ["G"], ["(sub ※)"]],
    ]);
    expect(readings("καρπον] + αυτων j(mg)v(mg)(sub ※) ⟨127 (sub ÷)⟩")).toEqual([
      ["+", ["αυτων"], ["j"], ["(mg)"]],
      ["+", ["αυτων"], ["v"], ["(mg)", "(sub ※)"]],
      ["+", ["αυτων"], ["127"], ["⟨HP⟩", "(sub ÷)"]],
    ]);
    // the lemma's own words under a sign, and a sign before the words: the whole reading's
    expect(readings("και 4°—ξηρα 2°] sub ÷ jv : ⟨+ ※ εις 127⟩ : pr ※ κ̅ς̅ v(mg)")).toEqual([
      ["", [], ["j", "v"], ["sub", "÷"]],
      ["+", ["εις"], ["127"], ["⟨HP⟩", "※"]],
      ["pr", ["κ̅ς̅"], ["v"], ["※", "(mg)"]],
    ]);
    // against a siglum of the lemma: G reads the lemma, under the sign
    const [lemma] = read("αυτου aG(sub ※)M(mg)] om rell").lines[0].notes;
    expect(lemma.lemmaWitnesses).toEqual(["a", "M"]);
    expect(lemma.readings.map((r) => [r.op, r.words, r.witnesses, r.marks])).toEqual([
      ["", [], ["G"], ["(sub ※)"]],
      ["om", [], ["rell"], []],
    ]);
    expect(read("αυτου] + μου aG (sub ※)").problems).toEqual([
      "line 1: a sign set apart from its manuscript, write G(sub ※): + μου aG (sub ※)",
    ]);
  });

  it("keeps Ruth's leaves as they are", () => {
    expect(readBmLeaves("ruth").map(([n]) => n)).toEqual([
      241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251,
    ]);
  });

  // every transcribed book: no leaf with a problem, each one proofread, the rows in step
  for (const book of [...BM_BOOKS].filter((b) => readBmLeaves(b).length > 0))
    it(`keeps ${book}'s rows in step with its leaf files, every leaf proofread`, () => {
      const leaves = readBmLeaves(book);
      expect(leaves.flatMap(([n, l]) => l.file.problems.map((p) => `${n}: ${p}`))).toEqual([]);
      expect(leaves.filter(([, l]) => !l.proofread).map(([n]) => n)).toEqual([]);
      const { rows } = bmRows(book);
      expect(readText(`${BM_APPARATUS}/${bmStem(book)}.tsv`)).toBe(
        ROWS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("")
      );
    }, 120_000);

  it("shows usage, and names the fix for a wrong book", async () => {
    expect((await bmCli([])).stdout).toContain(
      "Usage: npm run gsb:brooke-mclean -- fetch PART LEAF..."
    );
    expect((await bmCli(["--help"])).stdout).toContain("Genesis is part 1.1, leaves 17-170");
    const r = await bmCli(["rows", "nosuch"]);
    expect([r.code, r.stderr]).toEqual([
      2,
      "unknown book 'nosuch': use its id in data/books.tsv (judg, ruth, 1kgdms, 3kgdms)\n",
    ]);
  });
});

describe("where B stands alone in Brooke–McLean (#217, #222 rule 5)", () => {
  // book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
  const note = (witness: string, kind: string, reading = "x"): ApparatusRow =>
    Object.fromEntries(
      ROWS_HEADER.split("\t").map((c, i) => [
        c,
        `ruth|1:1|241|2|1|λ|1:1|3|λόγος|${witness}|${kind}||${reading}||ok`.split("|")[i] ?? "",
      ])
    );
  const page = new Map([["ruth:241", "ABa-d(e)"]]);
  it("reads `rell` as the page's other manuscripts, B and those named left out", () => {
    const rows = [note("A", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page)).toEqual([
      [
        "ruth.1.1",
        "3",
        "λόγος",
        "241",
        "2",
        "1",
        "alone",
        "",
        "y A | z a b c d",
        "",
        "ABa-d(e)",
        "margin",
      ],
    ]);
  });
  it("leaves b (b′ and 𝑏 together) out of `rell` where either is named", () => {
    const rows = [note("𝑏", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page)[0][8]).toBe("y 𝑏 | z A a c d");
  });
  it("counts a manuscript on the page and not cited as reading B's text", () => {
    expect(bmBAlone([note("A", "substitution"), note("a", "substitution")], page)).toEqual([]);
  });
  it("finds B nearly alone, first hands only", () => {
    const rows = [
      note("A", "substitution", "y"),
      note("c", "agrees", ""),
      note("dᵃ", "agrees", ""),
      note("rell", "substitution", "z"),
    ];
    // rell: a b d (c is named; dᵃ is a corrector, but d is named in the note)
    expect(bmBAlone(rows, page)).toEqual([]);
    const near = bmBAlone(
      [...rows.slice(0, 2), note("d*", "substitution", "z"), note("rell", "substitution", "z")],
      page
    );
    expect(near[0].slice(6, 9)).toEqual(["nearly alone", "c", "y A | z d* a b"]);
  });
  it("is committed for Ruth and 1-4 Kingdoms", () => {
    expect(readText(BM_B_ALONE)).toBe(bmBAloneReport());
  }, 120_000);
});
