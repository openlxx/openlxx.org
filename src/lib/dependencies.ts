import type pg from "pg";

export default interface Dependencies {
  // The council database; see src/council/db.ts.
  readonly council: pg.Pool;
}
