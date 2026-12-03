// The redundancy pass over data/literal/overrides/ (`npm run gsb:literal --
// redundant`): which word overrides, single fields of them, and pinned
// verses leave the generated chapter unchanged when removed. A rule fix
// makes its workarounds redundant; this finds them, and `--apply` deletes
// them from the override files.
//
// Within a chapter the removals are greedy: each entry is tried with the
// ones before it already removed, so everything reported redundant can go
// together. Never reported redundant (README "Reviewed in the fourth
// round", #72): a `tag:` or `lemma:` field (it sets the parsing the database
// and the study page show) and an open-form `english:` ("his/its",
// "him/it"), a review judgment that guards against a later rule change.
// A word override in a pinned verse is `masked`: it does nothing while the
// pin stands, so a pin's removal must re-check it.

import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import type { OverrideEntry, WordOverride } from "./data-yaml.js";
import type { Env } from "./literal-data.js";

export type Status = "redundant" | "needed" | "keep" | "masked";

/** One row of the pass: an entry (kind word or pin), or one field of a word override. */
export interface Finding {
  readonly path: string;
  readonly key: string;
  readonly kind: "word" | "field" | "pin";
  readonly fields: readonly string[];
  readonly status: Status;
  readonly why: string;
}

/**
 * Whether a word override's FIELD is kept whatever the output says; with
 * READINGS (the output then includes each word's reading) a tag or lemma is
 * tried like any field.
 */
export function isKeptField(o: WordOverride, field: string, readings = false): boolean {
  return (
    (!readings && (field === "tag" || field === "lemma")) ||
    (field === "english" && !!o.english?.includes("/"))
  );
}

const fieldsOf = (o: WordOverride): string[] =>
  Object.keys(o).filter((k) => k !== "word" && k !== "why");

/** "gen.1.2#9" or "gen.1.2" → ["gen", "1"]. */
const chapterOf = (key: string): [string, string] => {
  const [book, ch] = key.split("#")[0].split(".");
  return [book, ch];
};

/** A finding's chapter, "gen.1": the group `redundancy` tried it in. */
export const findingChapter = (f: Finding): string => chapterOf(f.key).join(".");

/**
 * The entries the pass tries, by chapter ("gen.1"), chapters in the order
 * of their first entry: the order of the findings.
 */
export function chapterGroups(
  entries: readonly (readonly [string, OverrideEntry])[],
  books: ReadonlySet<string> = new Set(),
  why?: RegExp
): Map<string, (readonly [string, OverrideEntry])[]> {
  const groups = new Map<string, (readonly [string, OverrideEntry])[]>();
  for (const pe of entries) {
    const e = pe[1];
    if ("pending" in e) continue;
    const key = "word" in e ? e.word : e.verse;
    const [book, ch] = chapterOf(key);
    if (books.size > 0 && !books.has(book)) continue;
    if (why && !why.test(e.why)) continue;
    const g = `${book}.${ch}`;
    groups.set(g, [...(groups.get(g) ?? []), pe]);
  }
  return groups;
}

/**
 * The pass. ENTRIES are the override files' entries with their paths, in
 * file order; GENERATE renders a chapter (book id, chapter as in a ref) with
 * an env, or false when that chapter is not generated. BOOKS and WHY limit
 * the entries tried.
 */
export function redundancy(
  env: Env,
  entries: readonly (readonly [string, OverrideEntry])[],
  generate: (e: Env, book: string, chapter: string) => string | false,
  books: ReadonlySet<string> = new Set(),
  why?: RegExp,
  readings = false
): Finding[] {
  // ponytail: mutable working copies, one entry removed and restored at a time
  const overrides = new Map(env.overrides);
  const pins = new Map(env.pins);
  const work: Env = { ...env, overrides, pins };
  const findings: Finding[] = [];
  for (const [g, group] of chapterGroups(entries, books, why)) {
    const [book, ch] = g.split(".");
    const baseline = generate(work, book, ch);
    if (baseline === false) continue;
    const same = (): boolean => generate(work, book, ch) === baseline;
    // pins first: removing one unmasks its words' overrides
    const ordered = [
      ...group.filter(([, e]) => "verse" in e),
      ...group.filter(([, e]) => "word" in e),
    ];
    for (const [path, e] of ordered) {
      if ("verse" in e) {
        pins.delete(e.verse);
        const ok = same();
        if (!ok) pins.set(e.verse, e.literal);
        findings.push({
          path,
          key: e.verse,
          kind: "pin",
          fields: [],
          status: ok ? "redundant" : "needed",
          why: e.why,
        });
        continue;
      }
      if (!("word" in e)) continue;
      const o = e;
      const fields = fieldsOf(o);
      const row = (status: Status, fs: readonly string[] = fields): Finding => ({
        path,
        key: o.word,
        kind: "word",
        fields: fs,
        status,
        why: o.why,
      });
      if (pins.has(o.word.split("#")[0])) {
        findings.push(row("masked"));
        continue;
      }
      const removable = fields.filter((f) => !isKeptField(o, f, readings));
      if (removable.length === 0) {
        findings.push(row("keep"));
        continue;
      }
      if (removable.length === fields.length) {
        overrides.delete(o.word);
        if (same()) {
          findings.push(row("redundant"));
          continue;
        }
        overrides.set(o.word, o);
      }
      const dropped: string[] = [];
      for (const f of removable) {
        const rest = Object.fromEntries(
          Object.entries(o).filter(([k]) => k !== f && !dropped.includes(k))
        ) as unknown as WordOverride;
        const before = overrides.get(o.word);
        overrides.set(o.word, rest);
        if (same()) dropped.push(f);
        else if (before) overrides.set(o.word, before);
      }
      const left = fields.filter((f) => !dropped.includes(f));
      if (left.length === 0) {
        // (each field went alone: an override with no fields is none)
        overrides.delete(o.word);
        findings.push(row("redundant"));
        continue;
      }
      findings.push(row(left.every((f) => isKeptField(o, f, readings)) ? "keep" : "needed"));
      for (const f of dropped) {
        findings.push({
          path,
          key: o.word,
          kind: "field",
          fields: [f],
          status: "redundant",
          why: o.why,
        });
      }
    }
  }
  return findings;
}

/** The findings as TSV rows: file key kind fields status why. */
export function findingsTsv(findings: readonly Finding[]): string {
  const clean = (s: string) => s.replace(/[\t\n]/g, " ");
  return (
    "file\tkey\tkind\tfields\tstatus\twhy\n" +
    findings
      .map((f) =>
        [basename(f.path), f.key, f.kind, f.fields.join(","), f.status, f.why].map(clean).join("\t")
      )
      .join("\n") +
    (findings.length > 0 ? "\n" : "")
  );
}

/**
 * Delete the redundant entries and fields from TEXT, an overrides file
 * (block style: an entry is a "- word:"/"- verse:" line and its indented
 * lines; a word override's fields are one line each).
 */
export function applyToText(text: string, findings: readonly Finding[]): string {
  const lines = text.split("\n");
  const entryStart = (key: string): number =>
    lines.findIndex((l) => l === `- word: "${key}"` || l === `- verse: "${key}"`);
  const entryEnd = (start: number): number => {
    let i = start + 1;
    while (i < lines.length && lines[i].startsWith("  ")) i++;
    return i;
  };
  const drop = new Set<number>();
  for (const f of findings) {
    if (f.status !== "redundant") continue;
    const start = entryStart(f.key);
    if (start < 0) throw new Error(`no entry ${f.key} in ${f.path}`);
    const end = entryEnd(start);
    if (f.kind === "field") {
      const i = lines.slice(start + 1, end).findIndex((l) => l.startsWith(`  ${f.fields[0]}: `));
      if (i < 0) throw new Error(`no field ${f.fields[0]} in ${f.key} (${f.path})`);
      drop.add(start + 1 + i);
    } else {
      for (let i = start; i < end; i++) drop.add(i);
    }
  }
  return lines.filter((_, i) => !drop.has(i)).join("\n");
}

/** `--apply`: rewrite each overrides file that has a redundant finding; the paths written. */
export function applyFindings(findings: readonly Finding[]): string[] {
  const paths = [...new Set(findings.filter((f) => f.status === "redundant").map((f) => f.path))];
  for (const p of paths) {
    writeFileSync(
      p,
      applyToText(
        readFileSync(p, "utf8"),
        findings.filter((f) => f.path === p)
      )
    );
  }
  return paths;
}
