import type pg from "pg";
import type { AskModel } from "../council/ai-suggest.js";

export default interface Dependencies {
  // The council database; see src/council/db.ts.
  readonly council: pg.Pool;
  // The model AI suggestions ask (#260); left out, src/council/ai-suggest.ts
  // anthropicModel() reads ANTHROPIC_API_KEY on each request. Tests set it.
  readonly ask?: AskModel | null;
}
