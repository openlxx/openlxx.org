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
(`web/prerender.ts`), so they read completely without JavaScript; the Express
server (`src/main.ts`) serves them from `build/web/`. The homepage's progress
numbers are read from `data/` at build time, and the reading text (`/read/`,
`/read/<book>/`, `/read/<book>/<chapter>/`) and the study edition
(`/study/<book>/<chapter>/`, with each chapter's word data beside it as
`chapter.json`) from the database, `build/gsb/gsb.sqlite`. The word audio is
served from `data/audio/word/` at `/audio/word/`.

```sh
make build          # the database (make gsb/db), the server and the site
npm run build       # the server and the site, once the database is built
npm run dev:web     # the site alone, with live reload
```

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
to start it.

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
secrets. Deploys never overwrite it.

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
4. **Check** — `deploy/doctor`, now against the synced tree and installed Node.
5. **Release** — `npm ci`, then build the database and the site into
   `tmp/build/` and swap it in for `build/` only once the whole build
   succeeded, so a failed build leaves the running site as it was. Each Node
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
