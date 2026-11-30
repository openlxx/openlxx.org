import { Home } from "./Home";
import { Layout } from "./Layout";
import type { Page } from "./page";
import { BookIndex, BookPage, ChapterPage } from "./Reading";
import { StudyPage } from "./Study";

export function App({ page }: { page: Page }) {
  return (
    <Layout>
      {page.kind === "home" ? (
        <Home stats={page.stats} />
      ) : page.kind === "books" ? (
        <BookIndex books={page.books} />
      ) : page.kind === "book" ? (
        <BookPage book={page.book} />
      ) : page.kind === "chapter" ? (
        <ChapterPage chapter={page.chapter} />
      ) : (
        <StudyPage chapter={page.chapter} />
      )}
    </Layout>
  );
}

/** The page's <title> and description. */
export function head(page: Page): { title: string; description: string } {
  const site = "the Greek Source Bible";
  switch (page.kind) {
    case "home":
      return {
        title: `OpenLXX: ${site}`,
        description:
          "The Septuagint translated into English from the Greek, under one vocabulary, every word traceable to its Greek, and all of it in the public domain.",
      };
    case "books":
      return {
        title: `Read ${site}`,
        description: "The Septuagint in literal English, book by book, with the Greek alongside.",
      };
    case "book":
      return {
        title: `${page.book.english}: ${site}`,
        description: `${page.book.english} in the Greek Source Bible: its chapters in literal English from the Septuagint.`,
      };
    case "chapter":
      return {
        title: `${page.chapter.title}: ${site}`,
        description: `${page.chapter.title} in literal English from the Septuagint, with the Greek alongside.`,
      };
    case "study":
      return {
        title: `${page.chapter.title}, word by word: ${site}`,
        description: `${page.chapter.title} in the Septuagint's Greek, word by word, with each word's English, lemma, parsing and Koine audio.`,
      };
  }
}
