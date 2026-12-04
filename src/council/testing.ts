// For tests that touch council data. They run against the local database
// (`make db/up && make db/migrate`); in CI, against a Postgres service
// container on the same port. Locally they skip when it is not running; in CI
// they fail instead.

import pg from "pg";
import { CSRF_COOKIE } from "./auth.js";
import { LOCAL_CONNECTION_STRING, poolConfig } from "./db.js";

// A deprecation throws where it happens, so overlapping queries on one client
// (pg@9 makes them an error, #180) fail the test that runs them.
process.throwDeprecation = true;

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

// Test files run in parallel, and some tests count the active members (#119)
// or commit rows on several connections. Every test that touches council
// data holds this lock, so they take turns and see only their own members.
const takeTurn = (client: pg.Client) =>
  client.query("SELECT pg_advisory_xact_lock(hashtext('council tests'))");

// Runs fn in a transaction that is always rolled back, so tests leave no rows.
export async function withRollback(fn: (db: pg.ClientBase) => Promise<void>): Promise<void> {
  const client = await connect();
  try {
    await client.query("BEGIN");
    await takeTurn(client);
    await fn(client);
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}

// For a test that commits rows on connections of its own (and removes them):
// runs fn while holding the turn, so no other council test sees those rows.
export async function inTurn(fn: () => Promise<void>): Promise<void> {
  const client = await connect();
  try {
    await client.query("BEGIN");
    await takeTurn(client);
    await fn();
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}

/** A browser: keeps cookies, does not follow redirects. */
export function browser(base: string) {
  const jar = new Map<string, string>();
  const request = async (path: string, form?: Record<string, string>) => {
    const res = await fetch(base + path, {
      method: form ? "POST" : "GET",
      redirect: "manual",
      headers: {
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? new URLSearchParams(form) : undefined,
    });
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const at = pair!.indexOf("=");
      const value = pair!.slice(at + 1);
      if (value && !cookie.includes("Expires=Thu, 01 Jan 1970")) jar.set(pair!.slice(0, at), value);
      else jar.delete(pair!.slice(0, at));
    }
    return res;
  };
  /** Opens the form at PATH, then posts it with its CSRF token. */
  const submit = async (path: string, form: Record<string, string>) => {
    await request(path);
    return request(path, { _csrf: jar.get(CSRF_COOKIE)!, ...form });
  };
  /** The page the stub renderer drew. */
  const page = async (res: Response) =>
    (await res.json()) as { page: { account: Record<string, unknown> }; viewer: unknown };
  return { jar, request, submit, page };
}

/**
 * For saveVersion in tests that approve or accept: a version counts as
 * aligned (#200) without real groups, where its alignment is not what is tested.
 */
export const ALIGNED = { groups: [], aligned: true } as const;
