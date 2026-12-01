// The council database: check it, migrate it, reset the local one.
//
//   npm run council:db -- doctor    what is wrong, and what to run
//   npm run council:db -- doctor --pending-ok   the same, but pending migrations
//                                   only a note (the deploy, before it migrates)
//   npm run council:db -- migrate   apply the pending migrations (dbmate up)
//   npm run council:db -- reset     drop and re-create the local database
//
// Make targets: db/up, db/doctor, db/migrate, db/reset, db/generate.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { CouncilDbSettings, councilDbSettings, poolConfig } from "./db.js";

const MIGRATIONS_DIR = "db/migrations";

const USAGE = `Usage: npm run council:db -- <command>

Commands:
  doctor   check the settings, the connection and pending migrations
           (--pending-ok: pending migrations are a note, not a failure)
  migrate  apply the pending migrations in ${MIGRATIONS_DIR}/
  reset    drop the local database and migrate it from scratch

With no DB_CONNECTION_STRING set, these use the local database from
compose.yaml (start it with \`make db/up\`). Otherwise they use
DB_CONNECTION_STRING, with TLS verified against DB_CA_CERTIFICATE (the
certificate text, or a path to it).`;

const isLocal = () => !process.env.DB_CONNECTION_STRING;

function migrationVersions(): readonly string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => name.split("_")[0])
    .sort();
}

async function doctor(pendingOk: boolean): Promise<boolean> {
  const ok = (what: string) => console.log(`  ok    ${what}`);
  const fail = (what: string, fix: string) => {
    console.log(`  FAIL  ${what} -> ${fix}`);
    return false;
  };

  const settings = (() => {
    try {
      return councilDbSettings();
    } catch (error) {
      return error as Error;
    }
  })();
  if (settings instanceof Error) {
    return fail("database settings", settings.message);
  }
  ok(
    isLocal()
      ? "settings: the local database (compose.yaml)"
      : "settings: DB_CONNECTION_STRING with DB_CA_CERTIFICATE"
  );

  const client = new pg.Client(poolConfig(settings));
  try {
    await client.connect();
  } catch (error) {
    return fail(
      `connect (${(error as Error).message || (error as { code?: string }).code})`,
      isLocal()
        ? "run `make db/up` (start Docker Desktop first if Docker is not running)"
        : "check DB_CONNECTION_STRING, the certificate, and that the database accepts connections from this host"
    );
  }
  try {
    ok("connect");
    const applied = await client
      .query<{ version: string }>("SELECT version FROM schema_migrations")
      .then((result) => new Set(result.rows.map((row) => row.version)))
      .catch(() => new Set<string>());
    const pending = migrationVersions().filter((version) => !applied.has(version));
    if (pending.length > 0 && pendingOk) {
      console.log(`  note  ${pending.length} migration(s) pending (${pending.join(", ")})`);
    } else if (pending.length > 0) {
      return fail(
        `${pending.length} migration(s) pending (${pending.join(", ")})`,
        "run `make db/migrate`"
      );
    } else {
      ok("migrations applied");
    }
    return true;
  } finally {
    await client.end();
  }
}

// dbmate takes a URL, so the certificate goes in as sslrootcert, a path. The
// URL holds the password, so it goes in the environment, never on the
// command line, where any user on the host could read it.
function dbmate(settings: CouncilDbSettings, ...args: readonly string[]): number {
  const directory = settings.ca ? mkdtempSync(path.join(tmpdir(), "council-db-")) : undefined;
  try {
    const url = new URL(settings.connectionString);
    if (directory && settings.ca) {
      const certificate = path.join(directory, "ca.crt");
      writeFileSync(certificate, settings.ca, { mode: 0o600 });
      url.searchParams.set("sslmode", "verify-full");
      url.searchParams.set("sslrootcert", certificate);
    } else if (!url.searchParams.has("sslmode")) {
      url.searchParams.set("sslmode", "disable");
    }
    const result = spawnSync(
      "dbmate",
      ["--migrations-dir", MIGRATIONS_DIR, "--no-dump-schema", ...args],
      { stdio: "inherit", env: { ...process.env, DATABASE_URL: url.toString() } }
    );
    if (result.error) {
      console.error(
        `Cannot run dbmate (${result.error.message}): run \`npm ci\`, then try again through npm run.`
      );
      return 1;
    }
    return result.status ?? 1;
  } finally {
    if (directory) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...options] = argv;
  switch (command) {
    case "doctor": {
      const healthy = await doctor(options.includes("--pending-ok"));
      console.log(
        healthy ? "The council database is ready." : "Fix the FAIL line above, then run this again."
      );
      return healthy ? 0 : 1;
    }
    case "migrate":
      return dbmate(councilDbSettings(), "up");
    case "reset":
      if (!isLocal()) {
        console.error("reset only drops the local database; unset DB_CONNECTION_STRING to use it.");
        return 2;
      }
      return dbmate(councilDbSettings(), "drop") || dbmate(councilDbSettings(), "up");
    default:
      console.log(USAGE);
      return command === undefined || command === "--help" || command === "-h" ? 0 : 2;
  }
}

process.exitCode = await main(process.argv.slice(2));
