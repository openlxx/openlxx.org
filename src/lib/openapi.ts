// The public API's OpenAPI 3.1 description (#134), served at
// /api/v1/openapi.json. The prose is in README.md ("The API"); api.test.ts
// fails when a route is added to src/lib/api.ts and not here, or the reverse.

const str = { type: "string" } as const;
const nullable = (type: string) => ({ type: [type, "null"] });
const int = { type: "integer" } as const;
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object, description: string) => ({
  description,
  content: { "application/json": { schema } },
});
const ERRORS = {
  "404": json(ref("Error"), "Not found."),
  "500": json(ref("Error"), "The query failed."),
  "503": json(ref("Error"), "The database is not built yet."),
};
const path = (name: string, description: string, example: string) => ({
  name,
  in: "path",
  required: true,
  description,
  schema: str,
  example,
});
const query = (name: string, description: string, schema: object = str, example?: string) => ({
  name,
  in: "query",
  description,
  schema,
  ...(example && { example }),
});
const PAGE = query("page", "The page, from 1.", { type: "integer", minimum: 1, default: 1 });
/** Every answer carries the license and the database's date beside its body. */
const answer = (properties: object, required: string[]) => ({
  type: "object",
  required: ["license", "updated", ...required],
  properties: { license: { const: "CC0-1.0" }, updated: str, ...properties },
});

export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "The Greek Source Bible API",
    version: "1",
    description:
      "Read-only JSON over the Greek Source Bible (openlxx.org): the Septuagint's Greek word by word with lemma and parsing, the literal English, the readable English the review council has approved, the concordance and search. Anonymous and open to any origin. Every answer is public domain (CC0 1.0).",
    license: { name: "CC0-1.0", identifier: "CC0-1.0" },
  },
  externalDocs: { url: "https://github.com/openlxx/openlxx.org#the-api" },
  servers: [{ url: "https://openlxx.org/api/v1" }],
  paths: {
    "/": {
      get: {
        operationId: "routes",
        summary: "The routes",
        responses: {
          "200": json(
            answer({ name: str, statement: str, routes: { type: "object" }, docs: str }, [
              "routes",
            ]),
            "The routes."
          ),
        },
      },
    },
    "/openapi.json": {
      get: {
        operationId: "openapi",
        summary: "This description",
        responses: { "200": json({ type: "object" }, "OpenAPI 3.1.") },
      },
    },
    "/books": {
      get: {
        operationId: "listBooks",
        summary: "The Old Testament's books in order, with each chapter's verse count",
        responses: {
          "200": json(
            answer({ books: { type: "array", items: ref("Book") } }, ["books"]),
            "The books."
          ),
          ...ERRORS,
        },
      },
    },
    "/books/{book}/{chapter}": {
      get: {
        operationId: "getChapter",
        summary: "A chapter, word by word",
        parameters: [
          path("book", "The book's slug or id.", "genesis"),
          path("chapter", "The chapter.", "1"),
        ],
        responses: { "200": json(ref("Passage"), "The chapter."), ...ERRORS },
      },
    },
    "/books/{book}/{chapter}/{verses}": {
      get: {
        operationId: "getVerses",
        summary: "A verse or a range of verses, word by word",
        parameters: [
          path("book", "The book's slug or id.", "genesis"),
          path("chapter", "The chapter.", "1"),
          path("verses", "A verse label or a range of two, in printed order.", "1-3"),
        ],
        responses: { "200": json(ref("Passage"), "The verses."), ...ERRORS },
      },
    },
    "/lemmas/{lemma}": {
      get: {
        operationId: "getLemma",
        summary: "A lemma's senses, forms and verses",
        parameters: [
          path("lemma", "The lemma exactly as the concordance spells it.", "ἀρχή"),
          PAGE,
        ],
        responses: { "200": json(ref("Lemma"), "The lemma."), ...ERRORS },
      },
    },
    "/search": {
      get: {
        operationId: "search",
        summary: "Search by Greek form, lemma or English, accents optional",
        parameters: [
          {
            ...query("q", "The query; a trailing * matches a prefix.", str, "κητος"),
            required: true,
          },
          query(
            "kind",
            "What to search; guessed from the query when left out.",
            { enum: ["greek", "lemma", "english"] },
            "lemma"
          ),
          PAGE,
        ],
        responses: {
          "200": json(ref("Search"), "A page of matching verses, 100 to a page."),
          "400": json(ref("Error"), "An empty query or an unknown kind."),
          ...ERRORS,
        },
      },
    },
  },
  components: {
    schemas: {
      Error: { type: "object", required: ["error"], properties: { error: str } },
      Book: {
        type: "object",
        properties: {
          id: str,
          slug: str,
          english: str,
          greek: str,
          deuterocanonical: { type: "boolean" },
          comparison: { type: "boolean" },
          chapters: {
            type: "array",
            items: { type: "object", properties: { chapter: str, verses: int } },
          },
        },
      },
      Word: {
        type: "object",
        properties: {
          id: { type: "string", description: "<ref>#<n>", example: "gen.1.1#2" },
          n: {
            type: "number",
            description: "Its number in Swete's verse; 3.001 is put in after 3",
          },
          word: str,
          pre: nullable("string"),
          post: nullable("string"),
          lemma: nullable("string"),
          morph: { type: ["string", "null"], description: "Robinson parsing code" },
          sense: { type: ["string", "null"], description: "The concordance sense used" },
        },
      },
      Verse: {
        type: "object",
        properties: {
          ref: { type: "string", example: "gen.1.1" },
          verse: str,
          swete: {
            type: ["string", "null"],
            description: "Swete's chapter:verse where it differs",
          },
          english: { type: ["string", "null"], description: "The English Bible's number" },
          greek: { type: "string", description: "Our text; empty where it lacks the verse" },
          words: { type: "array", items: ref("Word") },
          departures: {
            type: "array",
            description: "Where our text is not Swete's, and why",
            items: {
              type: "object",
              properties: {
                n: { type: "number" },
                status: { type: "string", enum: ["omitted", "added", "corrected"] },
                swete: {
                  type: ["string", "null"],
                  description: "Swete's word; null for one put in",
                },
                rule: nullable("string"),
                witness: { type: ["string", "null"], description: "The manuscripts it rests on" },
              },
            },
          },
          literal: {
            type: ["object", "null"],
            properties: {
              text: str,
              segments: {
                type: "array",
                items: {
                  type: "object",
                  properties: { text: str, words: { type: "array", items: { type: "number" } } },
                },
              },
            },
          },
          readable: {
            type: ["string", "null"],
            description: "Only where the council has approved it",
          },
        },
      },
      Passage: answer(
        {
          book: {
            type: "object",
            properties: { id: str, slug: str, english: str, greek: str },
          },
          chapter: str,
          verses: { type: "array", items: ref("Verse") },
        },
        ["book", "chapter", "verses"]
      ),
      Lemma: answer(
        {
          lemma: str,
          senses: {
            type: "array",
            items: { type: "object", properties: { sense: str, gloss: str, why: str } },
          },
          uses: int,
          forms: {
            type: "array",
            items: { type: "object", properties: { form: str, uses: int } },
          },
          verses: {
            type: "object",
            properties: {
              total: int,
              page: int,
              pages: int,
              refs: { type: "array", items: str },
            },
          },
        },
        ["lemma", "senses", "uses", "forms", "verses"]
      ),
      Search: answer(
        {
          q: str,
          kind: str,
          total: int,
          page: int,
          pages: int,
          note: str,
          books: {
            type: "array",
            items: { type: "object", properties: { english: str, count: int } },
          },
          lemmas: { type: "array", items: str },
          hits: {
            type: "array",
            items: {
              type: "object",
              properties: {
                ref: str,
                label: str,
                href: str,
                words: { type: "array", items: { type: "number" } },
                greek: { type: "array", items: str },
                english: { type: ["array", "null"], items: str },
              },
            },
          },
        },
        ["q", "kind", "total", "page", "pages", "hits"]
      ),
    },
  },
} as const;
