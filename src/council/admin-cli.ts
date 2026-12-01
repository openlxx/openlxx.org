// Council admin from the command line (#116): the first admin's invite, so
// the first account needs no web page. Every later invite is made on the
// members page (/review/members/).
//
//   npm run council:admin -- invite --role admin
//
// On the server, `make deploy/invite` runs it with the deploy's database settings.

import { parseArgs } from "node:util";
import { newToken } from "./auth.js";
import { councilPool, isUnavailable, START_HINT } from "./db.js";
import { createInvite } from "./queries/accounts_sql.js";

const USAGE = `Usage: npm run council:admin -- invite [--role member|admin] [--note TEXT] [--origin URL]

Commands:
  invite   print an invite link (it works once, for 7 days) to send by hand

Options:
  --role     member (the default) or admin; the first account needs admin
  --note     who the link is for, shown to admins on /review/members/
  --origin   the site the link opens (default http://localhost:\${PORT:-3000})

Uses the local database from compose.yaml unless DB_CONNECTION_STRING is set
(see \`npm run council:db -- --help\`). On the server, run
\`make deploy/invite ROLE=admin\` in the deploy directory instead.`;

export const inviteLink = (origin: string, token: string): string =>
  `${origin.replace(/\/+$/, "")}/review/join/${token}`;

async function invite(options: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...options],
    options: {
      role: { type: "string", default: "member" },
      note: { type: "string", default: "" },
      origin: { type: "string", default: `http://localhost:${process.env.PORT ?? "3000"}` },
    },
  });
  if (values.role !== "member" && values.role !== "admin") {
    console.error(`--role must be member or admin, not ${values.role}.`);
    return 2;
  }
  const pool = councilPool();
  try {
    const { token, tokenHash } = newToken();
    await createInvite(pool, { tokenHash, role: values.role, note: values.note, invitedBy: null });
    console.log(
      `An invite for a new ${values.role}. Send it yourself; it works once, for 7 days:\n`
    );
    console.log(inviteLink(values.origin, token));
    return 0;
  } catch (error) {
    if (!isUnavailable(error)) throw error;
    console.error(
      `The council database is not available (${(error as Error).message}).\n` +
        (process.env.DB_CONNECTION_STRING
          ? "Run `npm run council:db -- doctor` with the same settings for the fix."
          : `To start it, ${START_HINT}.`)
    );
    return 1;
  } finally {
    await pool.end();
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...options] = argv;
  if (command === "invite" && !options.some((o) => o === "-h" || o === "--help")) {
    try {
      return await invite(options);
    } catch (error) {
      if ((error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
        console.error(`${(error as Error).message}\n\n${USAGE}`);
        return 2;
      }
      throw error;
    }
  }
  console.log(USAGE);
  return command === undefined || command === "--help" || command === "-h" || command === "invite"
    ? 0
    : 2;
}

process.exitCode = await main(process.argv.slice(2));
