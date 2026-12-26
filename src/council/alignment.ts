// A readable version's alignment to the Greek (#199, epic #198), shared by the
// server, which checks and stores it (db/migrations, alignment_groups), and
// the review pages, which show and edit it. Like anchors.ts, web/src bundles
// it, so it imports only what is as plain as itself.
//
// An alignment is a list of groups. Each pairs some Greek words (their n) with
// some readable words (numbered from 1, as readableWords counts them); either
// side may be discontiguous. A group with no Greek words is supplied English.
// Every group has readable words: Greek the English leaves unsaid goes in the
// group of the English nearest it. Complete means every Greek word and every
// readable word is in exactly one group (coverage).

import { readableWords } from "./anchors.js";
import { diffWords } from "./diff.js";

export interface Group {
  readonly greek: readonly number[];
  readonly readable: readonly number[];
}

/** A version's text with its alignment. */
export interface Aligned {
  readonly text: string;
  readonly groups: readonly Group[];
}

/** What is left to align: the Greek words (n) and readable words (from 1) in no group. */
export interface Coverage {
  readonly greek: readonly number[];
  readonly readable: readonly number[];
  readonly complete: boolean;
}

/** Each group's words in order, without repeats; groups with no readable words dropped. */
export const tidy = (groups: readonly Group[]): Group[] =>
  groups
    .map((g) => ({
      greek: [...new Set(g.greek)].sort((a, b) => a - b),
      readable: [...new Set(g.readable)].sort((a, b) => a - b),
    }))
    .filter((g) => g.readable.length > 0);

/**
 * GROUPS on the Greek words NS a verse has now: a word our text no longer has
 * (#452) leaves its group, and a group with none left goes, its English
 * unassigned; one that never had any (supplied English) stays.
 */
export const onWords = <G extends Group>(groups: readonly G[], ns: readonly number[]): G[] =>
  groups
    .map((g) => ({ ...g, greek: g.greek.filter((n) => ns.includes(n)) }))
    .filter((g, i) => g.greek.length > 0 || groups[i]!.greek.length === 0);

/**
 * Why GROUPS can't be an alignment of a verse with the Greek words NS and
 * COUNT readable words, or null. Words left out are allowed (coverage says
 * which); a word that is not in the verse, or in two groups, is not.
 */
export function alignmentProblem(
  ns: readonly number[],
  count: number,
  groups: readonly Group[]
): string | null {
  const greek = groups.flatMap((g) => g.greek);
  const readable = groups.flatMap((g) => g.readable);
  if (groups.some((g) => g.readable.length === 0))
    return "Select at least one English word for each group, or unpair it.";
  if (greek.some((n) => !ns.includes(n)) || readable.some((i) => i < 1 || i > count))
    return "This alignment names a word that is not in this verse or version. Reload the page and align again.";
  if (new Set(greek).size !== greek.length || new Set(readable).size !== readable.length)
    return "A word can only belong to one group. Reload the page and pair each word once.";
  return null;
}

/** The words of the verse (Greek NS, COUNT readable) in no group. */
export function coverage(ns: readonly number[], count: number, groups: readonly Group[]): Coverage {
  const greek = new Set(groups.flatMap((g) => g.greek));
  const readable = new Set(groups.flatMap((g) => g.readable));
  const left = {
    greek: ns.filter((n) => !greek.has(n)),
    readable: Array.from({ length: count }, (_, i) => i + 1).filter((i) => !readable.has(i)),
  };
  return { ...left, complete: left.greek.length === 0 && left.readable.length === 0 };
}

const words = (n: number, what: string) => `${n} ${what} ${n === 1 ? "word" : "words"}`;

/** "3 Greek words and 2 English words are left", or null when nothing is. */
export function leftToAlign(c: Coverage): string | null {
  const parts = [
    c.greek.length > 0 && words(c.greek.length, "Greek"),
    c.readable.length > 0 && words(c.readable.length, "English"),
  ].filter((p): p is string => typeof p === "string");
  if (!parts.length) return null;
  const said = parts.join(" and ");
  return `${said} ${c.greek.length + c.readable.length === 1 ? "is" : "are"} left`;
}

/** A word as carrying over compares it: case, punctuation and [brackets] ignored. */
export const bare = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") || w;

/**
 * The literal layer as an alignment (#156): its segments' English, each
 * segment a group with its Greek words; segments that share a Greek word (a
 * {cont: N} piece) are one group; a segment with none is supplied.
 */
export function literalAlignment(
  segments: readonly { readonly text: string; readonly ns: readonly number[] }[]
): Aligned {
  // Each segment's readable words, numbered through the verse.
  const counts = segments.map((s) => readableWords(s.text).length);
  const spans = segments.map((s, k) => {
    const start = counts.slice(0, k).reduce((a, b) => a + b, 0);
    return { ns: s.ns, readable: Array.from({ length: counts[k]! }, (_, i) => start + i + 1) };
  });
  // A segment joins the group of the first earlier segment it shares a Greek word with.
  const owner = spans.map((s, k) =>
    spans.findIndex((t, j) => j < k && t.ns.some((n) => s.ns.includes(n)))
  );
  const root = (k: number): number => (owner[k]! < 0 ? k : root(owner[k]!));
  const groups = spans.flatMap((_, k) => {
    if (root(k) !== k) return [];
    const members = spans.filter((_, j) => root(j) === k);
    return [{ greek: members.flatMap((t) => t.ns), readable: members.flatMap((t) => t.readable) }];
  });
  return { text: segments.map((s) => s.text).join(" "), groups: tidy(groups) };
}

/**
 * FROM's alignment carried over to TEXT (#156): a word of TEXT kept from
 * FROM's text (case, punctuation and brackets aside, by a word diff) stays in
 * its group; a group whose words are all gone leaves its Greek unassigned, and
 * every changed or added word is unassigned.
 */
export function carryOver(from: Aligned, text: string): Group[] {
  const old = readableWords(from.text);
  const parts = diffWords(old.map(bare).join(" "), readableWords(text).map(bare).join(" "));
  // kept[i]: the new word (from 1) old word i (from 0) became, if it was kept.
  const kept = parts.reduce<{ i: number; j: number; kept: ReadonlyMap<number, number> }>(
    (acc, p) => {
      const n = readableWords(p.text).length;
      if (p.kind === "del") return { ...acc, i: acc.i + n };
      if (p.kind === "ins") return { ...acc, j: acc.j + n };
      const more = Array.from({ length: n }, (_, k) => [acc.i + k, acc.j + k + 1] as const);
      return { i: acc.i + n, j: acc.j + n, kept: new Map([...acc.kept, ...more]) };
    },
    { i: 0, j: 0, kept: new Map() }
  ).kept;
  return tidy(
    from.groups.map((g) => ({
      greek: g.greek,
      readable: g.readable.flatMap((r) => (kept.has(r - 1) ? [kept.get(r - 1)!] : [])),
    }))
  );
}

/** A Greek word as suggestions (#201) match it. */
export interface GreekWord {
  readonly n: number;
  readonly word: string;
  readonly lemma?: string;
}

/** A word's form as matched: lower case, NFC, a grave accent as the acute it stands for (θεὸς, θεός). */
export const formKey = (w: Pick<GreekWord, "word">): string =>
  w.word
    .normalize("NFD")
    .replace(/\u0300/g, "\u0301")
    .normalize("NFC")
    .toLowerCase();

/** A word's lemma as matched; a word with no lemma is matched by its form. */
export const lemmaKey = (w: GreekWord): string => w.lemma?.normalize("NFC") ?? `=${formKey(w)}`;

/** A group as stored: with its Greek's lemmas and forms in Greek order, and its English. */
export interface StoredGroup extends Group {
  readonly lemmas: string | null;
  readonly forms: string | null;
  readonly english: string;
}

/** GROUPS of TEXT, for a verse with the Greek WORDS, as stored. */
export function storedGroups(
  words: readonly GreekWord[],
  text: string,
  groups: readonly Group[]
): StoredGroup[] {
  const english = readableWords(text);
  return tidy(groups).map((g) => {
    const greek = words.filter((w) => g.greek.includes(w.n));
    return {
      ...g,
      lemmas: greek.length ? greek.map(lemmaKey).join(" ") : null,
      forms: greek.length ? greek.map(formKey).join(" ") : null,
      english: g.readable.map((i) => english[i - 1]!).join(" "),
    };
  });
}

/** What the editor (#200) does: pair the selected words, mark selected English supplied, pair the whole verse, or unpair group GROUP. */
export type AlignAction = "pair" | "supplied" | "whole" | "unpair";

/**
 * GROUPS after ACTION with the selected Greek (n) and English (from 1)
 * words, of a verse with ALL its words; a selected word leaves the group it
 * was in. A string says why it can't be done.
 */
export function applyAlign(
  groups: readonly Group[],
  action: AlignAction,
  selected: Group,
  all: Group,
  group = -1
): Group[] | string {
  const without = (g: Group): Group => ({
    greek: g.greek.filter((n) => !selected.greek.includes(n)),
    readable: g.readable.filter((i) => !selected.readable.includes(i)),
  });
  switch (action) {
    case "whole":
      return tidy([all]);
    case "unpair":
      return groups.filter((_, i) => i !== group);
    case "supplied":
      if (!selected.readable.length) return "Select the English words that are supplied.";
      if (selected.greek.length)
        return "Supplied English has no Greek behind it: clear the Greek words, or pair them instead.";
      return tidy([...groups.map(without), { greek: [], readable: selected.readable }]);
    case "pair":
      if (!selected.readable.length) return "Select the English words to pair with the Greek.";
      if (!selected.greek.length)
        return "Select the Greek words too, or mark the English as supplied.";
      return tidy([...groups.map(without), selected]);
  }
}

/** A run of readable words in one group, as the readable layer's segments carry it (#203). */
export interface AlignedSegment {
  readonly text: string;
  /** The group's Greek words; none for supplied (or unaligned) English. */
  readonly ns: readonly number[];
  /** A later run of a group already begun: its Greek is continued ({cont: N}), not owned. */
  readonly cont: boolean;
}

/**
 * TEXT cut into segments by its GROUPS (#203): each run of readable words in
 * one group is a segment with the group's Greek words, the group's first run
 * owning them and any later run continuing them. A whole-verse group is one
 * segment with every Greek word.
 */
export function alignedSegments({ text, groups }: Aligned): AlignedSegment[] {
  const english = readableWords(text);
  const groupOf = english.map((_, i) => groups.findIndex((g) => g.readable.includes(i + 1)));
  const runs = english.reduce<{ readonly words: readonly string[]; readonly g: number }[]>(
    (acc, w, i) => {
      const last = acc.at(-1);
      return last && last.g === groupOf[i]
        ? [...acc.slice(0, -1), { words: [...last.words, w], g: last.g }]
        : [...acc, { words: [w], g: groupOf[i]! }];
    },
    []
  );
  return runs.map((r, k) => ({
    text: r.words.join(" "),
    ns: r.g < 0 ? [] : groups[r.g]!.greek,
    cont: r.g >= 0 && runs.slice(0, k).some((p) => p.g === r.g),
  }));
}
