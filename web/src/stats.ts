/** Facts about the project, read from data/ when the site is built (web/prerender.ts). */
export interface Stats {
  /** Old Testament books (with the comparison texts) whose Greek is transcribed. */
  booksTranscribed: number;
  booksTotal: number;
  /** Words in the transcribed Septuagint. */
  greekWords: number;
  /** Chapters with the generated hyper-literal English. */
  literalChapters: number;
  /** Words and lemmas with Koine audio. */
  audioSpellings: number;
}
