// The MCP endpoint's tools and instructions (#134), apart from the server
// (./mcp.ts) so the page on how to connect (web/src/Mcp.tsx) lists the same
// tools without bundling Express.

/** The protocol versions this server speaks, newest first. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

/** Tool calls per address per minute. The API's own answers are cached by browsers; these are not. */
export const CALLS_PER_MINUTE = 120;

export const INSTRUCTIONS = `The Greek Source Bible (openlxx.org): the Septuagint, the Greek Old Testament, as transcribed from Swete's edition, every word tagged with its lemma and Robinson parsing code, with a literal English layer aligned word by word and a readable English layer where the review council has approved it. Read only. Everything it returns is public domain (CC0 1.0): quote and reuse it freely, no attribution needed.

- list_books gives the books (slug and id) and their chapters. Books are named by slug ("genesis", "psalms") or id ("gen").
- get_passage gives a chapter or verses: the Greek, the literal English and the readable English where approved. Ask for words only when you need each word's lemma and parsing.
- search finds verses by Greek form, lemma or English word; accents are optional, and a trailing * matches a prefix.
- lookup_lemma gives a lemma's senses (our glosses and why), its forms and the verses it is in. Spell the lemma as the concordance does; search with kind "lemma" finds it.

Verse refs look like "gen.1.1". Psalms and some other books are numbered as in the Septuagint, which can differ from English Bibles; each verse's "english" field gives the English number where it has one. Link a chapter as https://openlxx.org/study/<slug>/<chapter>/; search hits carry their own link (relative to https://openlxx.org).`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const PAGE = { type: "integer", minimum: 1, description: "The page, from 1." };

export const TOOLS = [
  {
    name: "list_books",
    title: "List the books",
    description:
      "The Septuagint's Old Testament books in order: each one's slug, id, English and Greek name, whether it is deuterocanonical, and its chapters with their verse counts.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ_ONLY,
  },
  {
    name: "get_passage",
    title: "Get a passage",
    description:
      "A chapter of the Septuagint, or a verse or range of verses in it: each verse's Greek, its literal English and its readable English where the council has approved it. With words, each Greek word's lemma, parsing and sense, and the literal English segment by segment with the Greek words each translates.",
    inputSchema: {
      type: "object",
      properties: {
        book: { type: "string", description: 'The book\'s slug or id: "genesis" or "gen".' },
        chapter: { type: "string", description: 'The chapter: "1".' },
        verses: {
          type: "string",
          description:
            'A verse or a range in printed order: "3", "2-4". Leave out for the chapter.',
        },
        words: {
          type: "boolean",
          description: "Include every Greek word's tags and the literal's segments. Default false.",
        },
      },
      required: ["book", "chapter"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "search",
    title: "Search the text",
    description:
      "Find verses by Greek form, lemma or English word, accents optional, 100 verses to a page. Each hit has its ref, a label, a link and its Greek and English with the matches at the odd indexes.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: 'The query: "κητος", "λόγ*", "firmament".' },
        kind: {
          type: "string",
          enum: ["greek", "lemma", "english"],
          description:
            "What to search. Left out, Latin letters search English and Greek letters the Greek forms.",
        },
        page: PAGE,
      },
      required: ["q"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "lookup_lemma",
    title: "Look up a lemma",
    description:
      "A lemma's concordance entry: its senses with our gloss and the reason for each, its forms with their counts, and the refs of the verses it is in, 500 to a page.",
    inputSchema: {
      type: "object",
      properties: {
        lemma: { type: "string", description: 'The lemma with its accents: "ἀρχή".' },
        page: PAGE,
      },
      required: ["lemma"],
    },
    annotations: READ_ONLY,
  },
] as const;
