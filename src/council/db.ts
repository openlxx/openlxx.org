// The council database (#89): Postgres, separate from gsb.sqlite, which stays
// the published text built from git. Schema in db/migrations/ (dbmate),
// queries in db/queries/, typed code generated into src/council/queries/ by
// sqlc. Every query function takes a pg.Pool or a pg.PoolClient.

import { readFileSync } from "node:fs";
import type { ErrorRequestHandler } from "express";
import pg from "pg";

// The compose.yaml database; used when DB_CONNECTION_STRING is not set.
export const LOCAL_CONNECTION_STRING = "postgres://openlxx:openlxx@127.0.0.1:55432/openlxx";

export const START_HINT =
  "run `make db/up && make db/migrate`, then `npm run council:db -- doctor`";

export interface CouncilDbSettings {
  readonly connectionString: string;
  // The CA certificate, as text. Only for a database other than the local one.
  readonly ca?: string;
}

// DB_CONNECTION_STRING and DB_CA_CERTIFICATE (the certificate text, or a path
// to it). Throws, naming the fix, when the certificate is missing or unreadable.
export function councilDbSettings(env: NodeJS.ProcessEnv = process.env): CouncilDbSettings {
  const connectionString = env.DB_CONNECTION_STRING;
  if (!connectionString) {
    return { connectionString: LOCAL_CONNECTION_STRING };
  }
  const certificate = env.DB_CA_CERTIFICATE;
  if (!certificate) {
    throw new Error(
      "DB_CONNECTION_STRING is set but DB_CA_CERTIFICATE is not: set it to the database's CA certificate (the text, or a path to it), or unset DB_CONNECTION_STRING to use the local database"
    );
  }
  if (certificate.includes("-----BEGIN")) {
    return { connectionString, ca: certificate };
  }
  try {
    return { connectionString, ca: readFileSync(certificate, "utf8") };
  } catch (error) {
    throw new Error(
      `DB_CA_CERTIFICATE names ${certificate}, which cannot be read (${(error as Error).message}): set it to the certificate text or a readable path`,
      { cause: error }
    );
  }
}

// TLS comes only from the certificate: ssl* parameters in the connection
// string (a managed database's sslmode=require) would replace it in pg.
export function poolConfig(settings: CouncilDbSettings): pg.PoolConfig {
  const url = new URL(settings.connectionString);
  for (const key of [...url.searchParams.keys()].filter((k) => k.startsWith("ssl"))) {
    url.searchParams.delete(key);
  }
  return {
    connectionString: url.toString(),
    ssl: settings.ca ? { ca: settings.ca, rejectUnauthorized: true } : false,
    // The server is small, and so is the council.
    max: 4,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  };
}

// The pool connects lazily, so the server starts whether or not the database is up.
export function councilPool(settings: CouncilDbSettings = councilDbSettings()): pg.Pool {
  const pool = new pg.Pool(poolConfig(settings));
  // An idle client losing its connection must not take the server down.
  pool.on("error", (error) => console.error(`council database: ${error.message}`));
  return pool;
}

const UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "3D000", // the database does not exist
  "42P01", // a table does not exist: migrations are pending
  "57P01", // the server is shutting down
  "57P03", // the server is starting up
]);

// Whether an error means the database is down, missing or not migrated, as
// opposed to a bug in a query.
export function isUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = (error as { code?: string }).code;
  return (
    (code !== undefined && UNAVAILABLE_CODES.has(code)) ||
    /timeout|Connection terminated/i.test(error.message) ||
    (error instanceof AggregateError && error.errors.some(isUnavailable))
  );
}

// Mounted after every route: a council route whose database is unavailable
// answers 503 with what to do; the rest of the site never touches it.
export function councilUnavailableHandler(nodeEnv: string): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (!isUnavailable(error)) {
      next(error);
      return;
    }
    console.error(`council database unavailable: ${(error as Error).message}`);
    const body =
      nodeEnv === "production"
        ? "The council is unavailable just now. The rest of the site works; please try again later.\n"
        : `The council database is not available (${(error as Error).message}).\nTo start it, ${START_HINT}.\n`;
    res.status(503).type("text/plain").send(body);
  };
}
