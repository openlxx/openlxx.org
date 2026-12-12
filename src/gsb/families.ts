// Each witness's family (#217, #222 rule 21): Hexaplaric, kaige, Lucianic.
// From data/witness-families.tsv, each row with its Greek-internal basis,
// and B's kaige stretches from data/reports/kaige/revised.tsv (#222 rule 3,
// found from the Greek style markers). A family is evidence about a
// witness; it never makes us prefer the Hebrew.
import { existsSync } from "node:fs";
import { readLines, splitTab } from "./core.js";
import { inStretch, readRevised, REVISED } from "./lucianic.js";

export const FAMILIES = "data/witness-families.tsv";

export interface FamilyRow {
  readonly source: string;
  readonly manuscript: string;
  readonly book: string;
  /** The verses (`c:v`, ours); "" for the whole book. */
  readonly from: string;
  readonly to: string;
  readonly family: string;
  readonly basis: string;
}

/** The families file's rows, then B's kaige stretches (none from a file that isn't there). */
export function readFamilies(path = FAMILIES, revised = REVISED): FamilyRow[] {
  const listed = (existsSync(path) ? readLines(path) : [])
    .slice(1)
    .filter((l) => l.trim() !== "")
    .map((l): FamilyRow => {
      const [source = "", manuscript = "", book = "", from = "", to = "", family = "", basis = ""] =
        splitTab(l);
      return { source, manuscript, book, from, to, family, basis };
    });
  const kaige = (existsSync(revised) ? readRevised(revised) : []).map((s): FamilyRow => ({
    ...s,
    source: "swete",
    manuscript: "B",
    family: "kaige",
    basis: `#222 rule 3: B's revised stretch by its kaige markers (${revised})`,
  }));
  return [...listed, ...kaige];
}

/** The families at BOOK's verse CV, by `<source> <manuscript>`. */
export function familiesAt(
  rows: readonly FamilyRow[],
  book: string,
  cv: string
): Map<string, string> {
  return new Map(
    rows
      .filter(
        (r) =>
          r.book === book &&
          (r.from === "" || inStretch([{ book, from: r.from, to: r.to || "999:999" }], book, cv))
      )
      .map((r) => [`${r.source} ${r.manuscript}`, r.family])
  );
}
