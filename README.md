# OpenLXX

The Greek Source Bible (GSB): a new English translation of the Septuagint, the
Greek Old Testament, made from our own transcription of Swete's edition, with
every Greek word tagged and every translation decision recorded. It will be
served at [openlxx.org](https://openlxx.org)
([openseptuagint.org](https://openseptuagint.org) redirects there).

The project was migrated from
[jamesaorson/ursinia](https://github.com/jamesaorson/ursinia), where it lived
under `gsb/` with Guile Scheme tooling, to TypeScript and React (see
jamesaorson/ursinia#104).

The translation's data, its formats and the owner's standing decisions are in
[`data/`](data/README.md); agents start with
[`data/AGENTS.md`](data/AGENTS.md) and the `gsb-transcribe` and
`gsb-translate` skills in [`.claude/skills/`](.claude/skills/README.md).

The server side started from a TypeScript service template: Express, SQLite,
Vitest, and a `Makefile` that covers everything from `make setup` to
`make deploy`.

Run `make` to see every target. Agents start with [`AGENTS.md`](AGENTS.md).

```sh
make setup   # install nvm, Node, and dependencies
make run     # run in dev mode
make test    # run tests
make check   # lint and typecheck
```

## The site

The pages are React, in `web/`, built by Vite and prerendered to static HTML
(`web/prerender.ts`) for speed and search engines; the site requires
JavaScript (#171) for everything interactive. The Express server
(`src/main.ts`) serves them from `build/web/`. The homepage's progress numbers
are read from `data/` at build time, and the reading text (`/read/`,
`/read/<book>/`, `/read/<book>/<chapter>/`) and the study edition
(`/study/<book>/<chapter>/`, with each chapter's word data beside it as
`chapter.json`) from the database, `build/gsb/gsb.sqlite`. The word audio is
served from `data/audio/word/` at `/audio/word/`.

```sh
make build          # the database (make gsb/db), the server and the site
npm run build       # the server and the site, once the database is built
npm run dev:web     # the site alone, with live reload
```

## The API

A read-only JSON API over `build/gsb/gsb.sqlite` (#132, part of #131), served
by `src/lib/api.ts` at `/api/v1/`. It is anonymous and open to any origin, and
every answer carries `license` (`CC0-1.0`) and `updated` (the database's
date). It serves what the site publishes: the readable English only where the
council has approved it, and none of the council's state. Answers are cached
for five minutes; errors are `{ "error": "…" }` with a 404, 500 or 503 (no
database: run `make gsb/db`).

- `GET /api/v1/`: the routes.
- `GET /api/v1/openapi.json`: this API as OpenAPI 3.1 (`src/lib/openapi.ts`;
  a test fails when it and the routes differ).
- `GET /api/v1/books`: `{ books: [{ id, slug, english, greek,
deuterocanonical, comparison, chapters: [{ chapter, verses }] }] }`, the Old
  Testament in order.
- `GET /api/v1/books/{book}/{chapter}` and
  `GET /api/v1/books/{book}/{chapter}/{verse or from-to}`: `{ book: { id,
slug, english, greek }, chapter, verses }`. `{book}` is the slug
  (`genesis`) or the id (`gen`); a range runs in printed order between two
  verse labels (`2-4`, `48a-50`). Each verse:

  ```json
  {
    "ref": "gen.1.1",
    "verse": "1",
    "swete": null,
    "english": "genesis.1.1",
    "greek": "ΕΝ ΑΡΧΗ ἐποίησεν …",
    "words": [
      {
        "id": "gen.1.1#2",
        "n": 2,
        "word": "ΑΡΧΗ",
        "pre": null,
        "post": null,
        "lemma": "ἀρχή",
        "morph": "N-DSF",
        "sense": "beginning"
      }
    ],
    "departures": [],
    "literal": {
      "text": "In beginning God made …",
      "segments": [{ "text": "In", "words": [1] }]
    },
    "readable": null
  }
  ```

  `swete` is Swete's own chapter:verse where it differs, `english` the
  English Bible's number (`psalm.23.1`) or null where English has none, and a
  literal segment's `words` are the numbers (`n`) of the Greek words it
  translates. `greek` and `words` are our own text (#452): `departures` lists
  each word of Swete's it leaves out (`{ "n": 5, "status": "omitted",
"swete": "Κύριος", "rule": "#222 rule 2", "witness": "M" }`), whose number is
  then not used, and `greek` is `""` where it leaves the whole verse out.

- `GET /api/v1/lemmas/{lemma}?page={n}`: `{ lemma, senses: [{ sense, gloss,
why }], uses, forms: [{ form, uses }], verses: { total, page,
pages, refs } }`, the lemma exactly as the concordance spells it (`ἀρχή`),
  with its verses' refs 500 to a page. `/api/v1/search?kind=lemma` finds a
  lemma typed without accents.

- `GET /api/v1/search?q={query}&kind={greek|lemma|english}&page={n}` (#133):
  the `/search/` page's search (`web/search.ts`) as JSON, 100 verses to a
  page. `kind` is guessed from the query when left out (Latin letters:
  `english`, else `greek`); accents are optional, and a trailing `*` matches
  a prefix.

  ```json
  {
    "q": "κητος",
    "kind": "lemma",
    "total": 9,
    "page": 1,
    "pages": 1,
    "books": [{ "english": "Genesis", "count": 1 }],
    "lemmas": ["κῆτος"],
    "hits": [
      {
        "ref": "gen.1.21",
        "label": "Genesis 1:21",
        "href": "/study/genesis/1/#genesis-1-21",
        "words": [6],
        "greek": ["καὶ ἐποίησεν ὁ θεὸς τὰ ", "κήτη", " τὰ μεγάλα …"],
        "english": ["And God made the great sea monsters …"]
      }
    ]
  }
  ```

  `words` are the numbers of the Greek words that matched (none for an
  English search); `greek` and `english` (the literal layer, or the approved
  readable one where only it matched) alternate text and matched words, so
  the odd indexes are the matches. `note` says why nothing was searched (a
  lemma prefix matching over 200 lemmas). An empty query or an unknown `kind`
  is a 400.

## The MCP endpoint

`/mcp/` is a remote [MCP](https://modelcontextprotocol.io) server (#134,
`src/lib/mcp.ts`) whose tools answer from the API above, so AI assistants
can read and search the text: `list_books`, `get_passage` (the Greek, the
literal and the approved readable English; with `words`, every word's tags),
`search` and `lookup_lemma`. It speaks the Streamable HTTP transport
without sessions or streams (each POST is one JSON-RPC message answered with
JSON), read only and anonymous, with the CC0 notice in its instructions, and
each address may make 120 tool calls a minute. A browser's GET of `/mcp/`
gets the page on how to connect from Claude Code, claude.ai, Claude Desktop
and other clients, for example:

```sh
claude mcp add --transport http openlxx https://openlxx.org/mcp/
```

`make mcp/doctor` (`npm run mcp -- doctor [URL]`) checks a running
server's endpoint, the local one by default or
`URL=https://openlxx.org/mcp/`.

## The review council

The readable English is written and agreed by a small invited council
(#89), verse by verse, on the site under `/review/`:

- **Versions.** A member edits the readable layer of a verse. Each save is a
  new version with its author and time; nothing is overwritten, and any two
  versions can be compared. A verse with no version starts from its literal
  text.
- **Alignment.** Each version is aligned to the Greek (#198): groups that
  pair Greek words with the readable words that render them, from one word
  to the whole verse, with English that has no Greek behind it marked
  supplied. A new version starts from the alignment of the one it was
  written from (or the literal's), carried over for the words it keeps; on
  the verse's page a member pairs the rest. The alignment is part of the
  version, so changing it saves a new version with the same text.
- **Earlier renderings.** A verse's page lists how the council rendered its
  Greek words and phrases in the verses it has accepted, matched by lemma
  sequence (the same forms first, the longest phrases first), each linked to
  its verse (#201). Only the council's own accepted, aligned verses feed it.
  From them the page builds a suggested version (#202): the longest
  renderings, the literal where there is none, in Greek word order, each
  piece linked to its source. "Start a version from this" puts it in the
  editor with its alignment; it is not a version until a member saves it.
- **AI suggestions.** On the new-version editor, "Suggest with AI" (#260)
  asks a model for the verse's readable English, from its Greek words
  (lemmas, parsing, concordance glosses), the literal layer, the council's
  versions, the readable English around it, the chapter and verse notes, and
  the name and footnote rules. The reply fills the editor; the server
  refuses one that is not a single plain verse (footnotes allowed). Saved,
  it is an ordinary version, marked "started from an AI suggestion" in its
  history. `POST /review/<book>/<chapter>/<verse>/suggest` (members only)
  answers `{ text }`, or `{ error }` with 503 when `ANTHROPIC_API_KEY` is
  unset or the model is unavailable, 429 past 10 suggestions per member per
  hour, 504 after 30 seconds, and 502 when the reply is not a verse.
- **Approvals.** A member approves one version of a verse and can withdraw.
  Only a version whose alignment covers every Greek and every English word
  can be approved or accepted (#200). A version is accepted when every
  active member (admins included) approves it, or when an admin accepts it
  with a public reason.
- **Threads.** Members comment on a whole verse, one word, or a range of
  words, in the Greek, the literal or the readable layer. Threads can be
  resolved and reopened.
- **Needs attention.** `/review/attention/` lists a member's threads with new
  replies, approvals now on an earlier version, verses waiting for their
  approval, and verses whose newest version waits on an alignment (verses
  accepted before alignments among them).
- **Progress.** `/review/` and `/review/<book>/` count the verses accepted,
  in review and untouched, and the open threads.
- **Publication.** `/read/` shows only approved readable verses (#161): a
  verse not yet approved keeps its number, with a marker linking to it on
  `/study/` and `/review/`, and draft readable text is shown on no public
  page but `/review/`. `/read/` and `/study/` show an accepted verse at
  once. Once every verse of a book is accepted,
  `npm run council:export -- <book>` (#126) writes it into
  `data/translation/` as the readable layer, `status: reviewed`, with each
  forced acceptance's reason and each resolved thread as a note starting
  `**Council.**` (prune those in the pull request), and records the export.
  It refuses a book with verses not yet accepted and names them. Once the
  export is deployed, `/read/` and `/study/` serve the book's prerendered
  chapters again, and `chapter.json`, `/search/` and the download show its
  text. A version accepted later in an exported book shows on `/read/` and
  `/study/` at once, as before; `npm run council:export -- status` lists the
  book as needing another export. The exported text is aligned to the Greek
  words by the council's own alignment (#203), and `/study/` highlights an
  accepted verse's readable words by it at once; a verse accepted before
  alignments keeps the #156 carry-over from the literal until the council
  aligns it. Email (#127) comes later.

The review pages require JavaScript (#171). With it
(`web/src/council.ts`, #124), selecting words in a layer offers to start a
thread on them, the verse page's forms act in place without a page load, and
`/review/members/` has a Copy button for a new invite or reset link.

Anyone can read every version, thread and approval; only members write.
Members agree when they join that their versions and comments are CC0 (see
[CONTRIBUTING.md](CONTRIBUTING.md)).

To run the council locally (Docker, and the database built by `make build`):

```sh
make setup        # once: Node and dependencies
make db/up        # start the local Postgres (compose.yaml)
make db/migrate   # create its tables
make build        # gsb.sqlite, the server and the site
make run          # the server on http://localhost:3000
npm run council:admin -- invite --role admin  # in another terminal
```

Open the printed link, choose a name and password, and you land on the
`/review/` hub as an admin. Invite more members from `/review/members/`.
`make db/doctor` says what is missing and what to run.

## The council database

The review council (#89) keeps its state in Postgres, apart from
`gsb.sqlite`. Locally it runs from `compose.yaml` and needs no settings:

```sh
make db/up        # start it (Docker)
make db/migrate   # apply db/migrations/ (dbmate)
make db/doctor    # what is wrong, and what to run
make db/reset     # drop the local database and migrate it again
make db/generate  # regenerate src/council/queries/ from db/queries/ (sqlc)
```

A schema change is a new migration (`npx dbmate new <name>`); a query is a
named statement in `db/queries/*.sql`, made into typed TypeScript by
`make db/generate`, which is committed (CI fails when it is stale). In
production the server reads `DB_CONNECTION_STRING` and `DB_CA_CERTIFICATE`
(the certificate text, or a path to it) and verifies TLS against it. The
server starts without the database; council pages then answer 503 and say how
to start it. The deploy installs those settings, migrates and checks the
database: see
[The council database in production](#the-council-database-in-production).

Council accounts (#115) are plain forms under `/review/`: `join/<token>`
(an invite, once, for 7 days), `sign-in/`, `sign-out/`, `reset/<token>` (once,
for 3 days) and `account/`. `councilAuth()` in `src/council/auth.ts` runs in
front of every `/review/` route: it limits and parses form bodies, rejects a
POST without the form's `_csrf` token, and sets `res.locals.member` (or null).
Guard a route with `requireMember` or `...requireAdmin`. Passwords are scrypt
hashes; invite, reset and session tokens are stored only as SHA-256 hashes.

Admins run the council from `/review/members/` (#116): invite links (with a
role and a private note), pending invites and revoking them, and per member a
reset link, admin or member, deactivate and reactivate. A new link is shown
once, to copy and send by hand. The last active admin cannot be deactivated or
made a member, and deactivating a member ends their sessions. The first admin
comes from the command line:

```sh
npm run council:admin -- invite --role admin  # a join link, local server
```

On the server, see
[The first admin](#the-first-admin).

## Deployment

The deployment story is ported from
[exokomodo/spigot](https://github.com/exokomodo/spigot). One Linux box runs two
things: systemd supervises the Node process on `127.0.0.1:3000`, and nginx
serves port 80/443 and proxies to it. Nothing else — no containers, no process
manager.

### Going live

Everything is set for openlxx.org. What is left is a server, DNS and one
secret:

1. **Create a server**: Debian or Ubuntu with systemd, ports 22, 80 and 443
   open.
2. **Make a deploy key** on your own machine:
   `ssh-keygen -t ed25519 -f openlxx-deploy -C openlxx-deploy -N ''`.
3. **Prepare the server** with [etc/bootstrap.sh](etc/bootstrap.sh), as root,
   giving it the key's public half:

   ```sh
   url=https://raw.githubusercontent.com/openlxx/openlxx.org/main/etc/bootstrap.sh
   curl -fsSL "$url" | sudo bash -s -- "$(cat openlxx-deploy.pub)"
   ```

   It installs git, make, a C toolchain, nginx, certbot and curl, creates the
   `deploy` user with passwordless sudo and the key, installs nvm, opens the
   firewall if ufw is present, and clones the repository to `/srv/openlxx`.
   Running it again is safe.

4. **Point DNS at the server**: A records (and AAAA, if it has IPv6) for
   `openlxx.org`, `www.openlxx.org`, `openseptuagint.org` and
   `www.openseptuagint.org`.
5. **Add the secret** `SSH_PRIVATE_KEY` to the repository (Settings → Secrets
   and variables → Actions) with the contents of `openlxx-deploy`, the private
   half.
6. **Deploy**: push to `main`, or run the Continuous Deployment workflow from
   the Actions tab. The deploy installs Node, builds, installs the nginx site and
   the systemd service, and, once DNS reaches the server, gets the TLS
   certificate and switches to HTTPS on its own.

The site's names, all in the `Makefile`:

- `SERVER_NAME` (`openlxx.org`): the canonical site, where the app is served
  and after which the certificate is named.
- `SERVER_ALIASES` (`www.openlxx.org openseptuagint.org
www.openseptuagint.org`): the other names. Over HTTPS they redirect
  permanently, keeping the path, to `https://openlxx.org`; over HTTP every name
  does. It must not be empty while the HTTPS config is in use.
- `SERVICE_NAME` (`openlxx`): names the systemd unit, the nginx site, the log
  files and `/etc/openlxx/openlxx.env`.
- `DEPLOY_DIR` on the server: `/srv/openlxx` (set by CD and the bootstrap).

### Server prerequisites

[etc/bootstrap.sh](etc/bootstrap.sh) sets all of this up. For reference:

- Debian/Ubuntu with systemd
- `nginx`
- `certbot` (for TLS)
- `git`, `make`, and a C toolchain (`build-essential`, `python3`) for the
  `sqlite3` native binding
- `nvm`, or the Node version from [.nvmrc](.nvmrc) installed system-wide. A
  non-interactive SSH shell never sources `nvm.sh`, so the `Makefile` looks
  under `$NVM_DIR/versions/node` when `node` is off `PATH` and pins the
  absolute path it finds into the systemd unit.
- A deploy user with `NOPASSWD` sudo, so CD can write `/etc` and restart units

Nothing else needs setting up by hand — the deploy clones the repo and installs
the Node version itself. To see what a host is still missing before deploying to
it, run `make deploy/doctor`; every failing check prints its own fix.

### Configuration files

All live in [etc/](etc/) and are templates — `@PLACEHOLDER@` tokens are
substituted from the `Makefile` variables at install time, so the port and
server name have exactly one source of truth.

- [etc/nginx/app.conf](etc/nginx/app.conf) →
  `/etc/nginx/sites-available/$SERVICE_NAME.conf`, symlinked into
  `sites-enabled/` (the stock `default` site is removed, since it also claims
  port 80). Installed when no certificate exists yet: port 80 only, proxying
  directly.
- [etc/nginx/app-tls.conf](etc/nginx/app-tls.conf) → the same destination,
  installed instead once `/etc/letsencrypt/live/$SERVER_NAME/` holds a
  certificate: port 80 redirects, port 443 proxies.
- [etc/nginx/snippets/app-proxy.conf](etc/nginx/snippets/app-proxy.conf) →
  `/etc/nginx/snippets/$SERVICE_NAME-proxy.conf`, the `proxy_pass` body both of
  the above include, so the proxy is defined once.
- [etc/systemd/app.service](etc/systemd/app.service) →
  `/etc/systemd/system/$SERVICE_NAME.service`
- [etc/systemd/app.env.example](etc/systemd/app.env.example) →
  `/etc/$SERVICE_NAME/$SERVICE_NAME.env`, only if that file does not exist yet

If `nginx -t` rejects a freshly installed config, the previous files are restored
and nginx is never reloaded, so a bad deploy cannot take the site down.

`/etc/$SERVICE_NAME/$SERVICE_NAME.env` is for host-specific overrides and
secrets. Deploys never overwrite it. `GSB_SUGGEST_MODEL` there names a model
for AI suggestions (#260) other than `claude-sonnet-5-5`.

Two more files hold the council database settings, and every CD deploy
rewrites them from the repository secrets (`make deploy/secrets`), so nothing
about the database is edited by hand:

- `/etc/$SERVICE_NAME/database.env` (root's, mode 0600): `DB_CONNECTION_STRING`,
  and `DB_CA_CERTIFICATE` naming the file below. The unit reads it after
  `$SERVICE_NAME.env`, so it wins.
- `/etc/$SERVICE_NAME/db-ca.crt` (mode 0644): the cluster's CA certificate.
  A systemd environment file cannot hold its several lines.

One more holds the key for AI suggestions on the review pages (#260), from
the optional `ANTHROPIC_API_KEY` secret:

- `/etc/$SERVICE_NAME/anthropic.env` (root's, mode 0600): `ANTHROPIC_API_KEY`.
  A deploy without the secret keeps the file as it is. With no key the server
  runs as usual, the Suggest with AI button says the suggestions are off, and
  `make deploy/doctor` notes it without failing.

A deploy by hand on the server (no secrets handed over) keeps them as they are.

### Deploying

```sh
make deploy
```

Run on the server, in order:

1. **Sync** — clones the repo if `$(DEPLOY_DIR)` has no checkout, otherwise
   fetches and hard-resets it to `origin/main`.
2. **Node** — sources `nvm.sh` and runs `nvm install && nvm use`, so the version
   in [.nvmrc](.nvmrc) is present before anything needs it.
3. **Re-exec** — `make` re-invokes itself in the deploy directory, so the rest of
   the run uses the Makefile that was just pulled and re-resolves the Node path
   that step 2 may have just created.
4. **Secrets** — `deploy/secrets` installs the council database settings CD
   handed over (see [Configuration files](#configuration-files)).
5. **Check** — `npm ci`, then `deploy/doctor`, now against the synced tree and
   installed Node. It fails, naming the fix, when the database settings are
   missing, the certificate does not parse or verify, or the database refuses
   the connection.
6. **Release** — build the database and the site into `tmp/build/`, apply
   the council migrations (`deploy/db`), and swap the build in for `build/`
   only once all of that succeeded, so a failed build or migration leaves the
   running site as it was. Each Node
   step's heap is capped (`DEPLOY_HEAP`, 512 MB) so an oversized build fails
   fast instead of swapping. Then install both config files, reload nginx,
   restart the service, and confirm the unit is actually active, dumping the
   last 50 journal lines and failing if it is not.

Useful overrides:

```sh
make deploy APP_PORT=3001         # override a default
make deploy/release   # rebuild and reinstall without pulling
make deploy/status    # unit status plus recent logs
make deploy/logs      # journalctl -f
```

### Continuous deployment

[cd.yml](.github/workflows/cd.yml) runs on every push to `main`: it loads the
deploy key, SSHes in and runs `make deploy`. All of the deploy logic lives in
the `Makefile`, so it behaves the same by hand.

It deploys once the `SSH_PRIVATE_KEY` secret exists. Until then each run skips
with a notice. No repository variables are needed; these are optional:

- `SSH_PRIVATE_KEY` (secret, required): the deploy key's private half.
- `DB_CONNECTION_STRING` and `DB_CA_CERTIFICATE` (secrets, required for the
  doctor to pass): the council database URL and its CA certificate (PEM text).
  Each deploy sends them over SSH on stdin, never on a command line or in a
  log, and installs them as above, so a changed secret takes effect on the
  next deploy.
- `ANTHROPIC_API_KEY` (secret, in the `prod` environment): the model key for
  AI suggestions (#260), sent and installed the same way. Without it the
  suggestions are off and the deploy goes on.
- `SSH_KNOWN_HOSTS` (secret): the output of `ssh-keyscan -H openlxx.org`, to
  pin the host key. Without it the key is trusted on first use each run, with a
  warning.
- `SSH_HOST` (variable): an address other than `openlxx.org`, such as the
  server's IP before DNS is set.
- `CERTBOT_EMAIL` (variable): an email for Let's Encrypt expiry notices.
- `CD_ENABLED` (variable): `false` stops deploys.
- `SSH_USER`, `SERVER_NAME`, `DEPLOY_DIR`, `APP_PORT` (variables): override
  `deploy`, `openlxx.org`, `/srv/openlxx` and `3000`.

### TLS

This repo owns the nginx config; certbot owns only the certificate. That split
is deliberate: `certbot --nginx` rewrites the installed site file, which the
next deploy would overwrite and break TLS. So certbot runs in `certonly
--webroot` mode instead, answering challenges from `/var/www/certbot`, which
both site configs serve, and never touches nginx config.

Every deploy runs `make deploy/tls-auto`. It checks which of `openlxx.org` and
its aliases already reach the server, by serving a token from the challenge
directory and fetching it back through each name, then has certbot issue,
extend or keep one certificate (named `openlxx.org`) for exactly those names.
So the first deploy after DNS points here switches the site to HTTPS, and a
name whose DNS is set later is added by the next deploy. If DNS is not there
yet, or issuance fails, the site keeps serving HTTP and the deploy succeeds.
To insist on HTTPS now, with failures reported as errors:

```sh
make deploy/tls                     # on the server
make deploy/tls CERTBOT_EMAIL=you@example.org   # with expiry notices
```

Without `CERTBOT_EMAIL` the Let's Encrypt account is registered with no email,
which Let's Encrypt allows; renewal does not depend on it. Renewal is certbot's
own systemd timer, and the `--deploy-hook` registered at issuance reloads nginx
after each renewal.

**Migrating a certificate first issued with `certbot --nginx`:** its renewal
config still names the nginx authenticator and installer, so renewals would keep
editing nginx. Force one reissue with `make deploy/tls CERTBOT_FORCE=1`, then
confirm with `sudo certbot certificates` that
`/etc/letsencrypt/renewal/openlxx.org.conf` reads `authenticator = webroot` with
no `installer = nginx`.

### The first admin

The council's first account needs no web page. On the server, in the deploy
directory, with the settings the deploy installed:

```sh
cd /srv/openlxx && make deploy/invite ROLE=admin NOTE="me"
```

It prints an `https://openlxx.org/review/join/...` link that works once, for 7
days; open it and choose a name and password. Every later invite is made on
`/review/members/`.

### The council database in production

A DigitalOcean managed Postgres cluster. The deploy installs its settings,
migrates it and checks it (above); these are set on DigitalOcean, by hand.

**Access.** The cluster accepts connections only from the server: under the
cluster's Settings, Trusted sources lists the openlxx.org droplet and nothing
else. With `doctl`:

```sh
doctl databases list                                   # the cluster's ID
doctl databases firewalls list <cluster-id>            # should show only the droplet
doctl databases firewalls append <cluster-id> --rule droplet:<droplet-id>
```

From anywhere else (your own machine included) a connection times out; to
run something against it by hand, do it on the server, or add your address
for the job and remove it after.

**Backups.** Managed clusters take a daily backup and keep the write-ahead log
for point-in-time recovery over the retention window; nothing to turn on, but
check they are there:

```sh
doctl databases backups list <cluster-id>              # one per day
```

**The restore drill.** Run it once, and again after any change to how the
database is set up. A restore never touches the live cluster: it makes a new
one.

1. Fork the cluster to a point in time (the control panel's Backups, "Restore
   from backup", does the same):

   ```sh
   doctl databases fork openlxx-council-drill \
     --restore-from-cluster-id <cluster-id> \
     --restore-from-timestamp "2026-12-01 12:00:00 +0000 UTC"
   doctl databases list   # wait until it is online; note its ID
   ```

   Leave out `--restore-from-timestamp` to restore the latest state.

2. Let the server reach it
   (`doctl databases firewalls append <drill-id> --rule droplet:<droplet-id>`),
   download the drill cluster's CA certificate to the server as
   `drill-ca.crt`, and from the checkout there:

   ```sh
   export DB_CONNECTION_STRING='<the drill cluster URI>'
   DB_CA_CERTIFICATE=drill-ca.crt npm run council:db -- doctor
   ```

   It should print `ok connect` and `ok migrations applied`.

   Then compare row counts in the drill and the live database (for each table
   in `db/migrations/`, e.g. `SELECT count(*) FROM users;` with `psql`): the
   drill holds what the live one held at the chosen time.

3. Delete the drill cluster (`doctl databases delete <drill-id>`), and on the
   server `unset DB_CONNECTION_STRING` and remove `drill-ca.crt`.

Record the date and the outcome on #114 (or a new issue) each time.

## License

This repository has two licenses, by what a file is:

- **The translation and its data are CC0** ([LICENSE-CC0](LICENSE-CC0)): the
  Greek text and our transcription of it, lemmas, grammar tags, glosses and
  their reasoning, both English layers, notes, transcription decisions, the
  pronunciation rules' output and the audio, and everything the build makes
  from them (the database, the published text). These live under `data/`. They
  are dedicated to the public domain with no attribution required, and every
  source they are built from is public domain or CC0 as well.
- **The code is MIT-0** ([LICENSE](LICENSE)): everything else, the TypeScript,
  the build and deploy tooling, and the site's code. MIT-0 needs no attribution
  either.

The software the code depends on (React, Express, and the rest) keeps its own
licenses.
