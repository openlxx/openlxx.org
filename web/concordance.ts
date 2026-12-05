// The concordance from the study edition's chapters (web/study.ts): every
// lemma with its senses, the forms it takes and each verse it is in. Run at
// build time by web/prerender.ts; nothing here reads the database again.
import {
  byBook,
  concordanceHref,
  concordanceLetterHref,
  lemmaBookHref,
  letterOf,
  studyHref,
  type ConcordanceLetter,
  type LemmaEntry,
  type LemmaLink,
  type Page,
  type StudyChapter,
} from "./src/page.js";

/** Greek order, accents and case ignored. */
export const greekOrder = new Intl.Collator("el", { sensitivity: "base" }).compare;

/** Each lemma's entry, in Greek alphabetical order. */
export function assembleConcordance(study: StudyChapter[]): LemmaEntry[] {
  const c = concordance();
  for (const chapter of study) c.add(chapter);
  return c.entries();
}

/**
 * The concordance built a chapter at a time: add() each study chapter in
 * order, then entries() gives each lemma's entry, in Greek alphabetical order.
 * It keeps only the entries, so the chapters can be dropped as they are added.
 */
export function concordance() {
  const entries = new Map<string, LemmaEntry>();
  const forms = new Map<string, Map<string, number>>();
  const add = (chapter: StudyChapter) => {
    const chapterHref = studyHref(chapter.book.slug, chapter.label);
    for (const item of chapter.items) {
      if (item.kind !== "verse") continue;
      for (const w of item.words) {
        if (!w.lemma) continue;
        let e = entries.get(w.lemma);
        if (!e) {
          e = {
            ...chapter.lemmas[w.lemma],
            lemma: w.lemma,
            senseUses: {},
            uses: 0,
            forms: [],
            books: [],
          };
          entries.set(w.lemma, e);
          forms.set(w.lemma, new Map());
        }
        e.uses++;
        if (w.sense) e.senseUses[w.sense] = (e.senseUses[w.sense] ?? 0) + 1;
        const f = forms.get(w.lemma)!;
        f.set(w.word, (f.get(w.word) ?? 0) + 1);
        let book = e.books.at(-1);
        if (book?.english !== chapter.book.english) {
          book = { english: chapter.book.english, slug: chapter.book.slug, verses: [] };
          e.books.push(book);
        }
        const href = `${chapterHref}#${item.anchor}`;
        if (book.verses.at(-1)?.href !== href)
          book.verses.push({ href, label: `${chapter.label}:${item.verse}` });
      }
    }
  };
  const done = (): LemmaEntry[] => {
    for (const [lemma, f] of forms)
      entries.get(lemma)!.forms = [...f]
        .map(([form, uses]) => ({ form, uses }))
        .sort((a, b) => b.uses - a.uses || greekOrder(a.form, b.form));
    return [...entries.values()].sort(
      (a, b) => greekOrder(a.lemma, b.lemma) || (a.lemma < b.lemma ? -1 : 1)
    );
  };
  return { add, entries: done };
}

/** The concordance's pages: one per href, so lemmas differing only in case share one. */
export function concordancePages(entries: LemmaEntry[]): Map<string, LemmaEntry[]> {
  const pages = new Map<string, LemmaEntry[]>();
  for (const e of entries) {
    const href = concordanceHref(e.lemma);
    // A lemma becomes a directory name: never let one leave /concordance/.
    if (/[/\\]|^\.\.?$/.test(e.lemma))
      throw new Error(`lemma ${JSON.stringify(e.lemma)} can't be a path`);
    // Nor take a letter's page (/concordance/α/).
    if (href === concordanceLetterHref(letterOf(e.lemma)))
      throw new Error(`lemma ${JSON.stringify(e.lemma)} has the same page as its letter`);
    pages.set(href, [...(pages.get(href) ?? []), e]);
  }
  return pages;
}

/**
 * The pages of the lemmas listed by book (byBook), one per lemma and book,
 * by href. They share the entries' verse lists: nothing new is held.
 */
export function lemmaBookPages(
  entries: LemmaEntry[]
): Map<string, Extract<Page, { kind: "lemma-book" }>> {
  const pages = new Map<string, Extract<Page, { kind: "lemma-book" }>>();
  for (const e of entries.filter(byBook))
    for (const book of e.books) {
      const href = lemmaBookHref(e.lemma, book.slug);
      // Case twins share a lemma's page; they can't both be listed by book.
      if (pages.has(href)) throw new Error(`${href} would be two lemmas' page`);
      pages.set(href, { kind: "lemma-book", lemma: e.lemma, book });
    }
  return pages;
}

/** The index's lines, by letter in the entries' order. */
export function letterLinks(entries: LemmaEntry[]): Map<string, LemmaLink[]> {
  const letters = new Map<string, LemmaLink[]>();
  for (const e of entries) {
    const k = letterOf(e.lemma);
    const link = {
      lemma: e.lemma,
      href: concordanceHref(e.lemma),
      uses: e.uses,
      gloss: e.senses[0]?.gloss || undefined,
    };
    letters.set(k, [...(letters.get(k) ?? []), link]);
  }
  return letters;
}

/** The index's letters, each with its page and how many lemmas it has. */
export const concordanceLetters = (letters: Map<string, LemmaLink[]>): ConcordanceLetter[] =>
  [...letters].map(([letter, ls]) => ({
    letter,
    href: concordanceLetterHref(letter),
    lemmas: ls.length,
  }));
