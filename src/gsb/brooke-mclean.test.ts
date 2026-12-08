import { describe, expect, it } from "vitest";
import { bmCli, bmRows } from "./brooke-mclean-cli.js";
import {
  BM_APPARATUS,
  bmManuscript,
  expandWitnesses,
  parseBmLeaf,
  readBmLeaves,
  splitSigla,
} from "./brooke-mclean.js";
import { readText } from "./core.js";
import { ROWS_HEADER } from "./swete-apparatus.js";

const W = expandWitnesses("AMNa-km-ya₂b₂e₂");

describe("Brooke–McLean's apparatus (#219)", () => {
  it("expands the leaf's witnesses and a note's sigla", () => {
    expect(W).toEqual([..."AMNabcdefghijkmnopqrstuvwxy", "a₂", "b₂", "e₂"]);
    expect(expandWitnesses("AMN(Δ₁₀)a-xa₂b₂e₂").slice(0, 4)).toEqual(["A", "M", "N", "Δ₁₀"]);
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

  it("keeps Ruth's rows in step with its leaf files, every leaf without a problem", () => {
    const leaves = readBmLeaves("ruth");
    expect(leaves.map(([n]) => n)).toEqual([241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251]);
    expect(leaves.flatMap(([, l]) => l.file.problems)).toEqual([]);
    const { rows } = bmRows("ruth");
    expect(readText(`${BM_APPARATUS}/08-ruth.tsv`)).toBe(
      ROWS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("")
    );
  });

  it("shows usage, and names the fix for a wrong book", async () => {
    expect((await bmCli([])).stdout).toContain(
      "Usage: npm run gsb:brooke-mclean -- fetch PART LEAF..."
    );
    const r = await bmCli(["rows", "nosuch"]);
    expect([r.code, r.stderr]).toEqual([
      2,
      "unknown book 'nosuch': use its id in data/books.tsv (ruth)\n",
    ]);
  });
});
