import { ACCOUNT_TITLES, AccountPage } from "./Account";
import { AttentionPage } from "./Attention";
import { ConcordanceIndex, LemmaBookPage, LemmaPage, LetterPage } from "./Concordance";
import { Home } from "./Home";
import { DataPage } from "./Data";
import { Layout } from "./Layout";
import { ListenPage } from "./Listen";
import { ProgressPage } from "./Progress";
import { MembersPage } from "./Members";
import { McpPage } from "./Mcp";
import {
  ACCOUNT,
  ATTENTION,
  DATA,
  LISTEN,
  MEMBERS,
  READ,
  REVIEW,
  SEARCH,
  STUDY,
  type Page,
  type Viewer,
} from "./page";
import { BookIndex, BookPage, ChapterPage } from "./Reading";
import { ReviewPage } from "./Review";
import { SearchPage } from "./Search";
import { StudyPage } from "./Study";

export function App({ page, viewer }: { page: Page; viewer?: Viewer | null }) {
  return (
    <Layout viewer={viewer} current={section(page)}>
      {page.kind === "home" ? (
        <Home stats={page.stats} />
      ) : page.kind === "books" ? (
        <BookIndex books={page.books} study={page.study} />
      ) : page.kind === "book" ? (
        <BookPage book={page.book} study={page.study} />
      ) : page.kind === "chapter" ? (
        <ChapterPage chapter={page.chapter} />
      ) : page.kind === "study" ? (
        <StudyPage chapter={page.chapter} />
      ) : page.kind === "concordance" ? (
        <ConcordanceIndex letters={page.letters} />
      ) : page.kind === "letter" ? (
        <LetterPage letter={page.letter} letters={page.letters} lemmas={page.lemmas} />
      ) : page.kind === "lemma" ? (
        <LemmaPage entries={page.entries} />
      ) : page.kind === "lemma-book" ? (
        <LemmaBookPage lemma={page.lemma} book={page.book} />
      ) : page.kind === "data" ? (
        <DataPage data={page.data} />
      ) : page.kind === "mcp" ? (
        <McpPage />
      ) : page.kind === "listen" ? (
        <ListenPage listen={page.listen} />
      ) : page.kind === "account" ? (
        <AccountPage account={page.account} />
      ) : page.kind === "review" ? (
        <ReviewPage review={page.review} />
      ) : page.kind === "progress" ? (
        <ProgressPage progress={page.progress} viewer={viewer} />
      ) : page.kind === "members" ? (
        <MembersPage members={page.members} />
      ) : page.kind === "attention" ? (
        <AttentionPage attention={page.attention} />
      ) : (
        <SearchPage search={page.search} />
      )}
    </Layout>
  );
}

/** The masthead link of the page's section, if it has one. */
export function section(page: Page): string | undefined {
  switch (page.kind) {
    case "books":
    case "book":
      return page.study ? STUDY : READ;
    case "chapter":
      return READ;
    case "study":
      return STUDY;
    case "listen":
      return LISTEN;
    case "search":
      return SEARCH;
    case "data":
    case "mcp":
      return DATA;
    case "review":
    case "progress":
      return REVIEW;
    case "attention":
      return ATTENTION;
    case "members":
      return MEMBERS;
    case "account":
      return page.account.form === "account" ? ACCOUNT : undefined;
    default:
      return undefined;
  }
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
      if (page.study)
        return {
          title: `Study ${site}`,
          description:
            "The Septuagint's Greek word by word, book by book, with each word's English, lemma, parsing and audio.",
        };
      return {
        title: `Read ${site}`,
        description:
          "The Septuagint in readable English, book by book, verse by verse as the review council accepts it.",
      };
    case "book":
      if (page.study)
        return {
          title: `${page.book.english}, word by word: ${site}`,
          description: `${page.book.english} in the Greek Source Bible's study edition: its chapters word by word.`,
        };
      return {
        title: `${page.book.english}: ${site}`,
        description: `${page.book.english} in the Greek Source Bible: its chapters in readable English from the Septuagint.`,
      };
    case "chapter":
      return {
        title: `${page.chapter.title}: ${site}`,
        description: `${page.chapter.title} in readable English from the Septuagint, verse by verse as the review council accepts it.`,
      };
    case "study":
      return {
        title: `${page.chapter.title}, word by word: ${site}`,
        description: `${page.chapter.title} in the Septuagint's Greek, word by word, with each word's English, lemma, parsing and Koine audio.`,
      };
    case "concordance":
      return {
        title: `Concordance: ${site}`,
        description:
          "Every lemma of the Septuagint's Greek with its senses, its forms and every verse it is in.",
      };
    case "letter":
      return {
        title: `${page.letter}, concordance: ${site}`,
        description: `The lemmas of the Septuagint's Greek under ${page.letter}, each with its senses, its forms and every verse it is in.`,
      };
    case "lemma": {
      const lemmas = page.entries.map((e) => e.lemma).join(", ");
      return {
        title: `${lemmas}, every use: ${site}`,
        description: `${lemmas} in the Septuagint: its senses and glosses, the forms it takes and every verse it is in.`,
      };
    }
    case "lemma-book":
      return {
        title: `${page.lemma} in ${page.book.english}, every use: ${site}`,
        description: `Every verse of ${page.book.english} in the Septuagint with ${page.lemma}.`,
      };
    case "data":
      return {
        title: `Download the data: ${site}`,
        description:
          "The whole Greek Source Bible as one public-domain SQLite database: the tagged Greek, the translation and its alignment, the concordance and every decision, with what it is for and how to use it.",
      };
    case "mcp":
      return {
        title: `Connect an AI assistant: ${site}`,
        description:
          "The Greek Source Bible as an MCP server for Claude and other AI assistants, and as a JSON API: how to connect, the tools and what to ask.",
      };
    case "listen":
      return {
        title: `Hear the Greek: ${site}`,
        description:
          "How the Septuagint sounded in Imperial Koine: each pronunciation rule with the most used words that follow it, to play and check by ear.",
      };
    case "account":
      return {
        title: `${ACCOUNT_TITLES[page.account.form]}: ${site}`,
        description:
          "The review council's accounts. Everyone can read the review pages without one.",
      };
    case "review": {
      const { chapter, verse } = page.review;
      const what = verse === undefined ? chapter.title : `${chapter.title}, verse ${verse}`;
      return {
        title: `${what}, council review: ${site}`,
        description: `${what} under review by the council: the Greek word by word, the literal English and the readable drafts.`,
      };
    }
    case "progress": {
      const what = page.progress.book?.english;
      return {
        title: `${what ? `${what}, council review` : "Council review"}: ${site}`,
        description: `How far the council has come with the readable English${what ? ` of ${what}` : ""}: verses accepted, in review and not yet started, with open threads.`,
      };
    }
    case "members":
      return {
        title: `Members: ${site}`,
        description: "The review council's members and invites, for admins.",
      };
    case "attention":
      return {
        title: `Needs attention: ${site}`,
        description: "New replies in your threads and the verses waiting for your approval.",
      };
    case "search":
      return {
        title: page.search.q ? `“${page.search.q}”, search: ${site}` : `Search ${site}`,
        description:
          "Find verses of the Septuagint by Greek word, lemma or English word, accents optional.",
      };
  }
}
