// The USFM editions as USX (XML) and USJ (JSON), version 3.1 (#293): the
// same chapters and verses as web/usfm.ts writes, from the same data, so the
// three formats say the same thing. A book is built as USJ, and its USX is
// written from that. The verse text the editions give is USFM, but only of
// the few kinds they write (\add, \w, \f + \fr \ft, the aligned edition's
// \zaln-s and \zaln-e milestones, and in the Greek a line break into \q1, \q2
// or \p), which inline() reads back.
import { chapters, header, type UsfmHead, type UsfmVerse } from "./usfm.js";

/** A USJ node: text, or a marker with its attributes and content. */
export type UsjNode = string | UsjElement;
export interface UsjElement {
  readonly type: string;
  readonly marker?: string;
  readonly content?: UsjNode[];
  readonly [attribute: string]: string | UsjNode[] | undefined;
}

const char = (marker: string, content: UsjNode[], attrs: Record<string, string> = {}) => ({
  type: "char",
  marker,
  content,
  ...attrs,
});

/** USFM attributes, key="value" ..., as an object. */
const attrs = (s: string) =>
  Object.fromEntries([...s.matchAll(/(\S+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));

/** A verse's USFM text as USJ: \add and \w as char, \f as a note, \zaln-s and \zaln-e as ms. */
export function inline(text: string): UsjNode[] {
  const out: UsjNode[] = [];
  const re =
    /\\add (.*?)\\add\*|\\w ([^|]*)\|(.*?)\\w\*|\\f \+ \\fr (\S+) \\ft (.*?)\\f\*|\\zaln-s \|(.*?)\\\*|\\zaln-e\\\*/gs;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    if (m[1] !== undefined) out.push(char("add", [m[1]]));
    else if (m[2] !== undefined) out.push(char("w", [m[2]], attrs(m[3])));
    else if (m[6] !== undefined) out.push({ type: "ms", marker: "zaln-s", ...attrs(m[6]) });
    else if (m[0].startsWith("\\zaln-e")) out.push({ type: "ms", marker: "zaln-e" });
    else
      out.push({
        type: "note",
        marker: "f",
        caller: "+",
        content: [char("fr", [m[4]]), char("ft", inline(m[5]))],
      });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** A book as USJ: the header, then each chapter's paragraphs, the verses as milestones in them. */
export function usjBook(head: UsfmHead, verses: Iterable<UsfmVerse>): UsjElement {
  const [id, paras] = header(head);
  const content: UsjNode[] = [
    { type: "book", marker: "id", code: head.code, content: [id] },
    ...paras.map(([marker, text]) => ({ type: "para", marker, content: [text] })),
  ];
  for (const ch of chapters(verses)) {
    content.push({
      type: "chapter",
      marker: "c",
      number: String(ch.c),
      sid: `${head.code} ${ch.c}`,
      ...(ch.ca === null ? {} : { altnumber: ch.ca }),
      ...(ch.cp === null ? {} : { pubnumber: ch.cp }),
    });
    let para: UsjNode[] = [];
    let lead = "";
    const open = (marker: string, vid?: string) => {
      para = [];
      content.push({ type: "para", marker, ...(vid ? { vid } : {}), content: para });
    };
    for (const v of ch.verses) {
      if (v.lead !== null) {
        lead = v.lead.slice(1);
        open(lead);
      } else if (lead !== "p") {
        lead = "p";
        open(lead);
      } else para.push(" ");
      const sid = `${head.code} ${ch.c}:${v.v}`;
      para.push({
        type: "verse",
        marker: "v",
        number: v.v,
        ...(v.va === null ? {} : { altnumber: v.va }),
        ...(v.vp === null ? {} : { pubnumber: v.vp }),
        sid,
      });
      // The Greek's printed lines: "\n\q2 " starts a paragraph inside the verse.
      const [first, ...lines] = v.text.split(/\n\\(\w+) ?/);
      para.push(...inline(first));
      for (let i = 0; i < lines.length; i += 2) {
        open(lines[i], sid);
        para.push(...inline(lines[i + 1]));
      }
    }
  }
  return { type: "USJ", version: "3.1", content };
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** An element's attributes as XML, its marker as style. */
function attributes(e: UsjElement, skip: readonly string[] = []): string {
  return Object.entries(e)
    .filter(
      ([k, v]) => !["type", "marker", "content", ...skip].includes(k) && typeof v === "string"
    )
    .map(([k, v]) => ` ${k}="${escape(v as string)}"`)
    .join("");
}

const xml = (nodes: readonly UsjNode[]): string =>
  nodes
    .map((n) =>
      typeof n === "string"
        ? escape(n)
        : n.type === "ms"
          ? `<ms style="${n.marker}"${attributes(n)}/>`
          : `<${n.type} style="${n.marker}"${attributes(n)}>${xml(n.content ?? [])}</${n.type}>`
    )
    .join("");

/**
 * A book as USX, from its USJ: the same paragraphs, with each verse and
 * chapter closed by an eid milestone, as USX 3 has them.
 */
export function usxBook(usj: UsjElement): string {
  const out = [`<?xml version="1.0" encoding="utf-8"?>`, `<usx version="${usj.version}">`];
  // The open paragraph's XML so far, to close a verse at its end.
  let para: string[] | null = null;
  let verse: string | null = null;
  let chapter: string | null = null;
  const flush = () => {
    if (para !== null) out.push(para.join("") + "</para>");
    para = null;
  };
  const endVerse = () => {
    if (verse !== null) para?.push(`<verse eid="${verse}"/>`);
    verse = null;
  };
  const endChapter = () => {
    endVerse();
    flush();
    if (chapter !== null) out.push(`<chapter eid="${chapter}"/>`);
  };
  for (const n of usj.content ?? []) {
    if (typeof n === "string") continue;
    if (n.type === "book")
      out.push(`<book code="${n.code}" style="id">${xml(n.content ?? [])}</book>`);
    else if (n.type === "chapter") {
      endChapter();
      chapter = n.sid as string;
      out.push(`<chapter number="${n.number}" style="c"${attributes(n, ["number"])}/>`);
    } else {
      const kids = n.content ?? [];
      // A paragraph that starts a verse ends the one before it in the paragraph before.
      if (typeof kids[0] !== "string" && kids[0]?.type === "verse") endVerse();
      flush();
      const open: string[] = [`<para style="${n.marker}"${attributes(n)}>`];
      para = open;
      for (const k of kids) {
        if (typeof k !== "string" && k.type === "verse") {
          endVerse();
          verse = k.sid as string;
          open.push(`<verse number="${k.number}" style="v"${attributes(k, ["number"])}/>`);
        } else open.push(xml([k]));
      }
    }
  }
  endChapter();
  out.push("</usx>");
  return out.join("\n") + "\n";
}
