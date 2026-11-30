// For tests that touch council data. They run against the local database
// (`make db/up && make db/migrate`); in CI, against a Postgres service
// container on the same port. Locally they skip when it is not running; in CI
// they fail instead.

import pg from "pg";
import { LOCAL_CONNECTION_STRING, poolConfig } from "./db.js";

const connect = async (): Promise<pg.Client> => {
  const client = new pg.Client(poolConfig({ connectionString: LOCAL_CONNECTION_STRING }));
  await client.connect();
  return client;
};

const reachable = await connect().then(
  (client) => client.end().then(() => true),
  () => false
);

// For describe.skipIf.
export const skipWithoutCouncilDb = !reachable && !process.env.CI;

// Runs fn in a transaction that is always rolled back, so tests leave no rows.
export async function withRollback(fn: (db: pg.ClientBase) => Promise<void>): Promise<void> {
  const client = await connect();
  try {
    await client.query("BEGIN");
    await fn(client);
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}
