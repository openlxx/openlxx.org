// For tests that touch council data. They run against the local database
// (`make db/up && make db/migrate`); in CI, against a Postgres service
// container on the same port. Locally they skip when it is not running; in CI
// they fail instead.

import pg from "pg";
import { CSRF_COOKIE } from "./auth.js";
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
