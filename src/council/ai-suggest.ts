// AI-suggested readable verses (#260): a council member asks a model for a
// first readable rendering of a verse, from what the project already has for
// it. The reply only fills the member's text box; nothing is saved until the
// member saves it, as an ordinary version marked "started from an AI
// suggestion".
//
// The model is Anthropic's, called with ANTHROPIC_API_KEY from the server's
// environment, read on each request: the server starts without it, and the
// endpoint answers 503 until it is set. GSB_SUGGEST_MODEL names another model.

import Anthropic from "@anthropic-ai/sdk";
import { failureLimiter } from "./auth.js";
import { cleanVersion, versionProblem } from "./versions.js";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** How long a suggestion may take before the member is told to try again. */
export const TIMEOUT_MS = 30_000;

/** Suggestions per member per hour. */
export const PER_HOUR = 10;

/** A suggestion is at most this long: a verse, with its footnotes. */
export const MAX_SUGGESTION = 1200;

/** Why a suggestion failed, as the endpoint answers it: its HTTP status and what the page says. */
export class SuggestError extends Error {
  constructor(
    readonly status: 429 | 502 | 503 | 504,
    message: string
  ) {
    super(message);
  }
}

export const NOT_CONFIGURED =
  "AI suggestions aren't configured on this server. Write the verse yourself, or ask an admin to enable them.";

/** Asks the model: the system prompt and the verse's context in, its reply out. Throws SuggestError. */
export type AskModel = (system: string, prompt: string) => Promise<string>;

/**
 * The model the server asks, or null when ANTHROPIC_API_KEY is unset. Read
 * on each request, never at startup, so a missing key never stops the server.
 */
export function anthropicModel(env: NodeJS.ProcessEnv = process.env): AskModel | null {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const model = env.GSB_SUGGEST_MODEL || DEFAULT_MODEL;
  return async (system, prompt) => {
    // No retries: the member waits at most TIMEOUT_MS, then may click again.
    const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const response = await client.beta.messages
      .create({
        model,
        max_tokens: 8000,
        output_config: { effort: "medium" },
        // A declined request is run again on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: [{ role: "user", content: prompt }],
      })
      .catch((error: unknown) => {
        throw modelError(error);
      });
    if (response.stop_reason === "refusal")
      throw new SuggestError(502, "The model declined to suggest this verse. Write it yourself.");
    if (response.stop_reason === "max_tokens")
      throw new SuggestError(502, "The model's reply was cut off. Try again.");
    return response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  };
}

/** What the member is told when the model call fails. */
function modelError(error: unknown): SuggestError {
  if (error instanceof Anthropic.APIConnectionTimeoutError)
    return new SuggestError(504, "The model took too long to answer. Try again.");
  if (error instanceof Anthropic.AuthenticationError)
    return new SuggestError(503, "The server's AI key was refused. Ask an admin to check it.");
  if (error instanceof Anthropic.RateLimitError)
    return new SuggestError(503, "The model is busy. Try again in a minute.");
  console.error(`AI suggestion failed: ${(error as Error).message}`);
  return new SuggestError(503, "The model is unavailable. Try again later.");
}

/**
 * Suggestions per member, PER_HOUR in a fixed hour.
 * ponytail: in memory, one process (as the sign-in limits); a restart forgets.
 */
export function suggestionLimiter(now: () => number = Date.now) {
  const limit = failureLimiter(PER_HOUR, 60 * 60 * 1000, now);
  return (member: number): void => {
    if (limit.blocked(String(member)))
      throw new SuggestError(
        429,
        `You have asked for ${PER_HOUR} suggestions this hour. Try again later.`
      );
    limit.fail(String(member));
  };
}

/** A Greek word as the prompt gives it. */
export interface PromptWord {
  readonly n: number;
  readonly word: string;
  readonly lemma?: string;
  readonly parse?: string;
  readonly gloss?: string;
}

/** What the project has for a verse, as the prompt gives it. */
export interface VerseContext {
  /** "Genesis 1:1". */
  readonly title: string;
  readonly words: readonly PromptWord[];
  readonly literal: string;
  /** The council's versions of the verse, oldest first. */
  readonly versions: readonly string[];
  /** The readable text of the verses around it: accepted, or the published draft. */
  readonly around: readonly { readonly verse: string; readonly text: string }[];
  /** The chapter's and the verse's notes (markdown). */
  readonly notes: readonly string[];
}

/** The rules the model follows, the same for every verse (so it caches). */
export const SYSTEM = `You suggest one verse of the readable layer of the Greek Source Bible, a new English translation of the Septuagint (Swete's edition). A council of human reviewers edits your suggestion before it becomes a version, so give them a sound starting point.

The readable layer is natural, accurate English, faithful to the Greek of this verse. It is translated from the Greek alone: never from the Hebrew, and never copied from another English Bible.

Rules:
- Proper names follow the project's transliteration of the Greek, exactly as the concordance glosses give them (Moyses, not Moses; Ierousalem, not Jerusalem; Abraam). Never use the traditional English form in the text. Where a reader would not recognize a name, you may give its traditional English form in a footnote.
- Where the Greek leaves a referent open, leave it open: do not replace a pronoun with a name.
- Keep the sense of every Greek word. Do not add ideas the Greek does not have.
- Read the verses around it for flow, and keep their wording for the same things.
- A footnote is written [the words](the note): the words it explains in square brackets, then the note in parentheses, right after. Use one only where it helps a reader: a name's traditional English form, an unclear or disputed reading, a word whose sense is uncertain. Most verses need none.
- No other markup: no asterisks, no italics, no headings, no verse numbers, no quotation marks around the verse.

Reply with the verse and nothing else: no preamble, no explanation, no notes outside the footnote markup.`;

/** The verse's context, as the model reads it. */
export function suggestionPrompt(c: VerseContext): string {
  const word = (w: PromptWord) =>
    `${w.n}. ${w.word}` +
    [w.lemma && `lemma ${w.lemma}`, w.parse, w.gloss && `gloss "${w.gloss}"`]
      .filter(Boolean)
      .map((x) => `; ${x}`)
      .join("");
  const section = (title: string, lines: readonly string[]) =>
    lines.length ? `## ${title}\n\n${lines.join("\n")}\n\n` : "";
  return (
    `# ${c.title}\n\n` +
    section("Greek words (number, word; lemma; parsing; concordance gloss)", c.words.map(word)) +
    section("Literal layer", [c.literal]) +
    section(
      "The council's versions so far, oldest first",
      c.versions.map((v, i) => `v${i + 1}: ${v}`)
    ) +
    section(
      "Readable English of the verses around it",
      c.around.map((a) => `${a.verse}: ${a.text}`)
    ) +
    section("Notes on the chapter and verse", c.notes) +
    `Suggest the readable English of ${c.title}. Reply with the verse only.`
  );
}

/**
 * The reply as a suggestion, or why it is not one: one verse, plain text with
 * footnotes only, within MAX_SUGGESTION. Refused rather than passed through.
 */
export function checkReply(reply: string): { text: string } | { problem: string } {
  const text = cleanVersion(reply);
  const problem = !text
    ? "The model gave no verse."
    : text.length > MAX_SUGGESTION
      ? "The model's reply is too long to be one verse."
      : /\n\s*\n/.test(text)
        ? "The model's reply is more than one verse."
        : /^["“'‘«].*["”'’»]$/s.test(text)
          ? "The model put the verse in quotation marks."
          : /[*_#`<>{}|\\]|^\s*(\d+[.:)]|[-•])\s/m.test(text)
            ? "The model's reply has markup other than footnotes."
            : versionProblem(text);
  return problem ? { problem } : { text };
}

/** Asks ASK for a suggestion for the verse in C: its text, or a SuggestError. */
export async function suggest(ask: AskModel, c: VerseContext): Promise<string> {
  const checked = checkReply(await ask(SYSTEM, suggestionPrompt(c)));
  if ("problem" in checked) throw new SuggestError(502, `${checked.problem} Try again.`);
  return checked.text;
}
