SHELL := /usr/bin/env
.SHELLFLAGS = bash -e -o pipefail -c
.DEFAULT_GOAL := help
.NOTPARALLEL:
.SILENT:
.ONESHELL:

ifndef VERBOSE
MAKEFLAGS += --no-print-directory
endif

ifneq (,$(wildcard ./.env))
	include .env
	export
endif

JS_EXEC ?= npm
JS_INSTALL ?= install

MAIN ?= ./src/main.ts
EXE ?= ./build/main.js

NODE_VERSION := $(shell cat .nvmrc 2>/dev/null)
NVM_DIR ?= $(HOME)/.nvm

# A non-interactive SSH shell never sources nvm.sh, so `node` is off PATH even
# when nvm installed it. Fall back to the nvm directory: the version in .nvmrc
# first, then the newest one present.
NODE_BIN ?= $(shell { \
	command -v node 2>/dev/null || true; \
	ls -1 $(NVM_DIR)/versions/node/v$(NODE_VERSION)*/bin/node 2>/dev/null | sort -V | tail -1 || true; \
	ls -1 $(NVM_DIR)/versions/node/v*/bin/node 2>/dev/null | sort -V | tail -1 || true; \
	} | head -1)

ifneq (,$(NODE_BIN))
export PATH := $(patsubst %/,%,$(dir $(NODE_BIN))):$(PATH)
endif

##@ Development Environment

.PHONY: setup
setup: setup/js ## Set up development environment

.PHONY: setup/js
setup/js: ## Install Node.js via nvm and project dependencies
	if ! [ -s "$$HOME/.nvm/nvm.sh" ]; then \
		curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash; \
	fi
	. $$HOME/.nvm/nvm.sh
	nvm install
	$(JS_EXEC) $(JS_INSTALL)

##@ Build

.PHONY: build
build: build/ts ## Build codebase

.PHONY: build/ts
build/ts: ## Compile TypeScript and build the site (the reading text is prerendered from the database)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(MAKE) gsb/db
	# tsc never removes old output: drop test files an earlier build compiled.
	rm -f build/*/*.test.* build/council/testing.*
	$(JS_EXEC) run build

.PHONY: clean
clean: ## Clean build artifacts
	rm -rf \
		./build \
		./tmp

##@ Run

.PHONY: run
run: ## Run the application (dev mode)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run dev

.PHONY: watch
watch: ## Watch for changes and recompile
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run watch

##@ Testing

.PHONY: test
test: ## Run tests
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run test

##@ Greek Source Bible

.PHONY: gsb/fetch
gsb/fetch: ## Download the pinned Greek Source Bible source texts into data/sources/
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:fetch

.PHONY: gsb
gsb: ## Rebuild the Greek Source Bible word tables (data/greek/) and reports from data/sources/
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:build

.PHONY: gsb/check
gsb/check: ## Verify the committed data/greek/ tables, reports and Swete apparatus tables match their sources
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:build:check
	$(JS_EXEC) run --silent gsb:swete -- apparatus rows --check

.PHONY: gsb/lint
gsb/lint: ## Check the Greek Source Bible translation files (data/translation/) and concordance
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:lint

.PHONY: gsb/literal
gsb/literal: ## Regenerate the scripted hyper-literal English (data/literal/) from the Greek, form analyses, glosses and overrides
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:literal -- generate

.PHONY: gsb/literal/check
gsb/literal/check: ## Check the data behind the scripted literal layer and lint its output
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:literal -- check

.PHONY: gsb/literal/redundant
gsb/literal/redundant: ## List the literal overrides, fields and pins that change nothing (BOOKS="gen exod" to limit; npm run gsb:literal -- redundant --help)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:literal -- redundant $(BOOKS)

# The database is built under build/ (gitignored), only when an input changed.
GSB_DB := build/gsb/gsb.sqlite
GSB_DB_INPUTS := $(wildcard data/books.tsv data/README.md data/schema.sql data/greek/*.tsv data/text/*.tsv data/lexicon/* \
	data/translation/*.md data/translation/*/*.yaml data/reports/*.tsv data/sources/*/README.md \
	data/sources/swete/*.tsv data/sources/swete/apparatus/*.tsv data/sources/swete/pages/*/*.txt data/lexicon/glosses/*.yaml \
	data/sources/brooke-mclean/apparatus/*.tsv data/sources/brooke-mclean/apparatus/*/*.txt \
	data/sources/holmes-parsons/*.tsv data/sources/holmes-parsons/notes/*/*.tsv \
	data/literal/*.yaml data/literal/*/*.yaml data/literal/*/*.tsv data/audio/capitals.tsv) \
	$(filter-out %.test.ts,$(wildcard src/gsb/*.ts))

.PHONY: gsb/db
gsb/db: $(GSB_DB) ## Build the Greek Source Bible database (build/gsb/gsb.sqlite) from data/ (only when an input changed)

$(GSB_DB): $(GSB_DB_INPUTS)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:db -- $@

.PHONY: gsb/audio gsb/audio/check
gsb/audio: $(GSB_DB) ## Make the missing or changed word and lemma audio (data/audio/word/) from the database; needs espeak-ng and ffmpeg at the versions in PINNED (src/gsb/audio.ts)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:audio

gsb/audio/check: $(GSB_DB) ## Fail if a Septuagint word or lemma audio file is missing or stale, or a file is unused
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:audio -- check

.PHONY: gsb/uses
gsb/uses: ## List every literal-layer use of a lemma with its sense and English (LEMMA=ἀρχή)
	if [ -z "$(LEMMA)" ]; then echo "Usage: make gsb/uses LEMMA=<lemma as in data/greek/>, e.g. make gsb/uses LEMMA=ἀρχή" >&2; exit 2; fi
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:uses -- "$(LEMMA)"

.PHONY: gsb/kaige
gsb/kaige: ## Count the #222 kaige style markers per chapter into data/reports/kaige/markers.tsv
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:kaige

.PHONY: gsb/swete/doctor
gsb/swete/doctor: ## Check the Swete transcription prerequisites (ffmpeg, Tesseract, grc model, cache)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete:fetch -- doctor

.PHONY: gsb/swete/status
gsb/swete/status: ## Show done/missing/failing Swete leaves (BOOK=gen)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete -- status $(or $(BOOK),gen)

.PHONY: gsb/swete/apparatus/status
gsb/swete/apparatus/status: ## Show done/missing/failing Swete apparatus leaves and OCR quality (BOOK=ruth)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete -- apparatus status $(or $(BOOK),ruth)

.PHONY: gsb/swete/apparatus/rows
gsb/swete/apparatus/rows: ## Rebuild a book's apparatus rows (NN-<id>.tsv) and report unmatched lemmas (BOOK=ruth)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete -- apparatus rows $(or $(BOOK),ruth)

.PHONY: gsb/swete/apparatus/batches
gsb/swete/apparatus/batches: ## List every book's apparatus leaves by state and the batches left to hand out (SIZE=12)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete -- apparatus batches $(or $(SIZE),12)

# Concurrent agents take the lock first: /bin/mkdir ~/.cache/gsb-swete/merge.lock
# (never plain mkdir, which may be aliased to mkdir -p); remove it after.
.PHONY: gsb/swete/merge
gsb/swete/merge: ## Rebuild the Swete verse tables, decisions.tsv, provenance.tsv from per-leaf files
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:swete -- merge

##@ Council database

SQLC ?= sqlc

.PHONY: db/up
db/up: ## Start the local council database (compose.yaml) and wait until it is ready
	if ! docker info >/dev/null 2>&1; then
		echo "Docker is not running: start Docker Desktop (or the Docker daemon), then run 'make db/up' again." >&2
		exit 1
	fi
	docker compose up --detach --wait postgres

.PHONY: db/doctor
db/doctor: ## Check the council database: settings, connection, pending migrations
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent council:db -- doctor

.PHONY: mcp/doctor
mcp/doctor: ## Check the MCP endpoint (/mcp/) of the running server, or URL=https://openlxx.org/mcp/
	$(JS_EXEC) run --silent mcp -- doctor $(URL)

.PHONY: db/migrate
db/migrate: ## Apply the pending council database migrations (db/migrations/)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent council:db -- migrate

.PHONY: db/reset
db/reset: ## Drop the local council database and migrate it from scratch
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent council:db -- reset

.PHONY: db/generate
db/generate: ## Regenerate the typed council queries (src/council/queries/) from db/queries/ with sqlc
	if ! command -v $(SQLC) >/dev/null 2>&1; then
		echo "sqlc is not installed: 'brew install sqlc' or 'go install github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1' (https://docs.sqlc.dev/en/latest/overview/install.html)." >&2
		exit 1
	fi
	$(SQLC) generate

##@ Dependencies

.PHONY: deps
deps: ## Install dependencies
	$(JS_EXEC) $(JS_INSTALL)

.PHONY: upgrade
upgrade: upgrade/ts ## Upgrade all dependencies

.PHONY: upgrade/ts
upgrade/ts: ## Upgrade TypeScript dependencies
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run check-updates
	$(JS_EXEC) $(JS_INSTALL)

##@ Code Quality

.PHONY: check
check: check/ts check/data ## Check code quality and the data files

.PHONY: check/ts
check/ts: ## Check TypeScript code quality (lint + types)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run lint

.PHONY: check/data
check/data: ## Check every YAML data file under data/ against its JSON Schema (data/schema/)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run --silent gsb:validate

.PHONY: lint
lint: lint/ts ## Lint codebase

.PHONY: lint/ts
lint/ts: ## Lint TypeScript code
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run lint

.PHONY: format
format: format/ts ## Format code

.PHONY: format/ts
format/ts: ## Format TypeScript code (Prettier)
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run fix:prettier

.PHONY: fix
fix: fix/ts ## Fix lint and format errors

.PHONY: fix/ts
fix/ts: ## Fix TypeScript lint and format errors
	if ! [[ -d ./node_modules ]]; then \
		$(JS_EXEC) $(JS_INSTALL); \
	fi
	$(JS_EXEC) run fix

##@ Deployment

# These targets run *on the server*, over SSH from the CD workflow. Override any
# of them on the command line, e.g. `make deploy APP_PORT=3001`.
#
# SERVICE_NAME names the systemd unit, the nginx site, the log files and
# /etc/<name>/<name>.env. SERVER_NAME is the site's one canonical hostname: nginx
# serves the app there, and the certificate is named after it. SERVER_ALIASES
# are the other names the site answers to; they redirect, keeping the path, to
# https://$(SERVER_NAME). Every template under etc/ substitutes these at
# install time, so renaming needs no file renames.
SERVICE_NAME ?= openlxx
SERVER_NAME ?= openlxx.org
SERVER_ALIASES ?= www.openlxx.org openseptuagint.org www.openseptuagint.org
DEPLOY_BRANCH ?= main
DEPLOY_DIR ?= $(CURDIR)
DEPLOY_USER ?= $(shell id -un)
REPO_URL ?= $(shell git remote get-url origin 2>/dev/null)
# Bound to loopback: nginx is the only thing that should reach the app directly.
APP_HOST ?= 127.0.0.1
APP_PORT ?= 3000
STATE_DIR ?= /mnt/$(SERVICE_NAME)
SUDO ?= sudo
NGINX_AVAILABLE_DIR ?= /etc/nginx/sites-available
NGINX_ENABLED_DIR ?= /etc/nginx/sites-enabled
NGINX_SNIPPETS_DIR ?= /etc/nginx/snippets
SYSTEMD_DIR ?= /etc/systemd/system

# Certbot runs in `certonly --webroot` mode, so it only ever writes to
# CERT_DIR and never edits the nginx config this repo owns.
ACME_WEBROOT ?= /var/www/certbot
CERT_DIR ?= /etc/letsencrypt/live/$(SERVER_NAME)
CERTBOT_EMAIL ?=
# Set to 1 to reissue even when the certificate is still valid. Needed once to
# migrate a certificate that was originally issued with `certbot --nginx`, since
# certbot only rewrites the renewal config when it actually issues.
CERTBOT_FORCE ?=

# The council database settings the service reads. CD writes them on every
# deploy from the DB_CONNECTION_STRING and DB_CA_CERTIFICATE repository
# secrets (deploy/secrets); /etc/$(SERVICE_NAME)/$(SERVICE_NAME).env stays
# hand-edited. DB_SECRETS is the directory CD hands over, holding
# connection-string and ca.crt; without it the installed files are kept.
DB_ENV_FILE ?= /etc/$(SERVICE_NAME)/database.env
DB_CA_FILE ?= /etc/$(SERVICE_NAME)/db-ca.crt
DB_SECRETS ?=
# The model key for AI suggestions (#260), written by deploy/secrets from the
# optional ANTHROPIC_API_KEY secret (DB_SECRETS/anthropic-api-key). Without
# it the installed file is kept, and without a file the suggestions are off.
AI_ENV_FILE ?= /etc/$(SERVICE_NAME)/anthropic.env
# Prefixes a command with the installed settings as environment variables,
# never arguments. The env file is root's, so it is read through sudo.
WITH_DB = DB_CONNECTION_STRING="$$($(SUDO) sed -n 's/^DB_CONNECTION_STRING=//p' $(DB_ENV_FILE) 2>/dev/null)" \
	DB_CA_CERTIFICATE=$(DB_CA_FILE)

# Substitutes the @PLACEHOLDER@ tokens in the etc/ templates.
RENDER = sed \
	-e 's|@SERVICE_NAME@|$(SERVICE_NAME)|g' \
	-e 's|@DEPLOY_DIR@|$(DEPLOY_DIR)|g' \
	-e 's|@DEPLOY_USER@|$(DEPLOY_USER)|g' \
	-e 's|@SERVER_NAME@|$(SERVER_NAME)|g' \
	-e 's|@SERVER_ALIASES@|$(SERVER_ALIASES)|g' \
	-e 's|@APP_HOST@|$(APP_HOST)|g' \
	-e 's|@APP_PORT@|$(APP_PORT)|g' \
	-e 's|@NODE_BIN@|$(NODE_BIN)|g' \
	-e 's|@EXE@|$(patsubst ./%,%,$(EXE))|g' \
	-e 's|@STATE_DIR@|$(STATE_DIR)|g' \
	-e 's|@DB_ENV_FILE@|$(DB_ENV_FILE)|g' \
	-e 's|@AI_ENV_FILE@|$(AI_ENV_FILE)|g' \
	-e 's|@ACME_WEBROOT@|$(ACME_WEBROOT)|g' \
	-e 's|@CERT_DIR@|$(CERT_DIR)|g'

.PHONY: deploy
deploy: deploy/pull ## Deploy on this host: sync, install Node, check, build, restart
	# Everything after the pull is re-invoked in the deploy directory so the
	# freshly pulled Makefile runs it, not the one make started with. The release
	# is a separate invocation so NODE_BIN is re-resolved after nvm installs Node.
	$(MAKE) -C $(DEPLOY_DIR) deploy/node
	$(MAKE) -C $(DEPLOY_DIR) deploy/release

.PHONY: deploy/release
deploy/release: deploy/secrets deploy/deps deploy/doctor deploy/build deploy/nginx deploy/systemd deploy/tls-auto ## Install secrets and dependencies, check, build, migrate, install configs and certificates, without syncing
	echo "Deployed $(SERVICE_NAME) from $$(git -C $(DEPLOY_DIR) rev-parse --short HEAD)"

.PHONY: deploy/pull
deploy/pull: ## Clone the repo if missing, otherwise reset it to origin/$(DEPLOY_BRANCH)
	if [ -d "$(DEPLOY_DIR)/.git" ]; then
		git -C $(DEPLOY_DIR) fetch --prune origin $(DEPLOY_BRANCH)
		git -C $(DEPLOY_DIR) checkout $(DEPLOY_BRANCH)
		git -C $(DEPLOY_DIR) reset --hard origin/$(DEPLOY_BRANCH)
	else
		if [ -z "$(REPO_URL)" ]; then
			echo "Error: no checkout at $(DEPLOY_DIR) and REPO_URL is unset."
			echo "Re-run as: make deploy REPO_URL=https://github.com/you/your-repo.git"
			exit 1
		fi
		echo "No checkout at $(DEPLOY_DIR); cloning $(REPO_URL)"
		# Only escalate when the parent directory is not already writable.
		mkdir -p $(DEPLOY_DIR) 2>/dev/null || $(SUDO) install -d -o $(DEPLOY_USER) $(DEPLOY_DIR)
		git clone --branch $(DEPLOY_BRANCH) $(REPO_URL) $(DEPLOY_DIR)
	fi

.PHONY: deploy/secrets
deploy/secrets: ## Install the secrets CD hands over (DB_SECRETS=<dir>: the council database, the AI key) into /etc
	# The AI key first: it is optional, and the database checks below may stop early.
	key=""
	if [ -n "$(DB_SECRETS)" ] && [ -f "$(DB_SECRETS)/anthropic-api-key" ]; then
		key="$$(cat "$(DB_SECRETS)/anthropic-api-key")"
	fi
	if [ -z "$$key" ]; then
		echo "ai: no ANTHROPIC_API_KEY handed over; keeping $(AI_ENV_FILE) as it is"
	elif [[ "$$key" =~ [[:space:]\"\'\\] ]]; then
		echo "ai: ANTHROPIC_API_KEY holds whitespace, a quote or a backslash; fix the secret. Keeping $(AI_ENV_FILE)" >&2
	else
		staged_key="$$(mktemp)"
		printf 'ANTHROPIC_API_KEY=%s\n' "$$key" > "$$staged_key"
		$(SUDO) install -D -o root -g root -m 0600 "$$staged_key" $(AI_ENV_FILE)
		rm -f "$$staged_key"
		echo "ai: installed $(AI_ENV_FILE)"
	fi
	if [ -z "$(DB_SECRETS)" ]; then
		echo "db: no secrets handed over; keeping $(DB_ENV_FILE) and $(DB_CA_FILE) as they are"
		exit 0
	fi
	connection="$$(cat "$(DB_SECRETS)/connection-string")"
	if [ -z "$$connection" ] || ! grep -q -- '-----BEGIN CERTIFICATE-----' "$(DB_SECRETS)/ca.crt"; then
		echo "db: the DB_CONNECTION_STRING or DB_CA_CERTIFICATE secret is empty; keeping the installed files"
		exit 0
	fi
	# systemd reads the env file itself: one line, no quoting. Refuse what a
	# URL never holds raw rather than write a file systemd misreads.
	if [[ "$$connection" =~ [[:space:]\"\'\\] ]]; then
		echo "db: DB_CONNECTION_STRING holds whitespace, a quote or a backslash; percent-encode it in the URL and update the secret" >&2
		exit 1
	fi
	staged="$$(mktemp)"
	trap 'rm -f "$$staged"' EXIT
	printf 'DB_CONNECTION_STRING=%s\nDB_CA_CERTIFICATE=%s\n' "$$connection" "$(DB_CA_FILE)" > "$$staged"
	$(SUDO) install -D -o root -g root -m 0600 "$$staged" $(DB_ENV_FILE)
	# A CA certificate is public, and the service user reads it.
	$(SUDO) install -D -o root -g root -m 0644 "$(DB_SECRETS)/ca.crt" $(DB_CA_FILE)
	echo "db: installed $(DB_ENV_FILE) and $(DB_CA_FILE)"

.PHONY: deploy/deps
deploy/deps: ## Install the exact dependencies (npm ci)
	$(JS_EXEC) ci

.PHONY: deploy/db
deploy/db: ## Apply the council database migrations with the installed settings, then check it
	if ! $(WITH_DB) $(JS_EXEC) run --silent council:db -- migrate; then
		echo "db: the migration failed, so the old build keeps serving. Run 'make deploy/doctor' on the server for the fix." >&2
		exit 1
	fi
	$(WITH_DB) $(JS_EXEC) run --silent council:db -- doctor

# The first admin's invite (#116), made on the server with the installed
# database settings: `make deploy/invite ROLE=admin`. Later invites are made
# on /review/members/.
ROLE ?= member
NOTE ?=
.PHONY: deploy/invite
deploy/invite: ## Print a council invite link (ROLE=admin|member, NOTE=...) using the deploy's database settings
	if ! [[ -d ./node_modules ]]; then \
		echo "No node_modules here: run 'make deploy' (or '$(JS_EXEC) ci') in $(DEPLOY_DIR) first." >&2; \
		exit 1; \
	fi
	$(WITH_DB) $(JS_EXEC) run --silent council:admin -- invite --role "$(ROLE)" --note "$(NOTE)" --origin "https://$(SERVER_NAME)"

.PHONY: deploy/node
deploy/node: ## Install the .nvmrc Node version via nvm
	if ! [ -s "$(NVM_DIR)/nvm.sh" ]; then
		echo "nvm is not installed at $(NVM_DIR); installing it"
		mkdir -p "$(NVM_DIR)"
		curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh \
			| NVM_DIR="$(NVM_DIR)" PROFILE=/dev/null bash
	fi
	cd $(DEPLOY_DIR)
	# nvm.sh trips `set -e` while loading; it reads .nvmrc from the cwd.
	set +e
	. $(NVM_DIR)/nvm.sh
	set -e
	nvm install
	nvm use
	node --version

# The build is staged in DEPLOY_STAGE and swapped in for ./build only once all
# of it succeeded: the running server reads build/ (main.js, web/, web-ssr/,
# gsb/gsb.sqlite), so building in place would take the site's pages down for
# the whole build, and for good if it failed. DEPLOY_HEAP caps each Node
# step's heap (MB) so a build that outgrows a small server fails at once with
# "heap out of memory" instead of swapping the host to a standstill.
DEPLOY_STAGE ?= ./tmp/build
DEPLOY_HEAP ?= 512

.PHONY: deploy/build
deploy/build: ## Build the database and site into DEPLOY_STAGE, migrate the council database, then swap the build in
	rm -rf $(DEPLOY_STAGE) $(DEPLOY_STAGE).old
	mkdir -p $(DEPLOY_STAGE)/gsb
	# A hard link to the live database lets make skip the rebuild when no input
	# changed. A rebuild writes a new file and renames it over the link, so the
	# live database is never written to.
	if [ -f $(GSB_DB) ]; then ln $(GSB_DB) $(DEPLOY_STAGE)/gsb/; fi
	export NODE_OPTIONS="--max-old-space-size=$(DEPLOY_HEAP)"
	$(MAKE) gsb/db GSB_DB=$(DEPLOY_STAGE)/gsb/gsb.sqlite
	BUILD_DIR=$(DEPLOY_STAGE) $(JS_EXEC) run build
	# Migrate only once the build succeeded, and swap only once migrated: a
	# failure in either leaves the old build serving.
	$(MAKE) deploy/db
	# Two renames: the site is without build/ only between them.
	if [ -d ./build ]; then mv ./build $(DEPLOY_STAGE).old; fi
	mv $(DEPLOY_STAGE) ./build
	rm -rf $(DEPLOY_STAGE).old
	echo "Swapped the new build into ./build"

.PHONY: deploy/nginx
deploy/nginx: ## Install the nginx site and reload nginx
	site=$(NGINX_AVAILABLE_DIR)/$(SERVICE_NAME).conf
	snippet=$(NGINX_SNIPPETS_DIR)/$(SERVICE_NAME)-proxy.conf
	staged="$$(mktemp)"
	backup="$$(mktemp -d)"
	trap 'rm -rf "$$staged" "$$backup"' EXIT
	# A failed `nginx -t` must not leave a broken config behind, or the next
	# unrelated reload breaks the site.
	for installed in "$$site" "$$snippet"; do
		if [ -f "$$installed" ]; then cp "$$installed" "$$backup/$$(basename "$$installed")"; fi
	done
	# Serve the HTTPS config only once a certificate actually exists, otherwise
	# nginx -t fails on the missing ssl_certificate and takes the deploy with it.
	if [ -f $(CERT_DIR)/fullchain.pem ]; then
		source=./etc/nginx/app-tls.conf
		echo "nginx: HTTPS ($(CERT_DIR))"
	else
		source=./etc/nginx/app.conf
		echo "nginx: HTTP only; run 'make deploy/tls' to issue a certificate"
	fi
	$(SUDO) install -d -m 0755 $(ACME_WEBROOT)
	$(RENDER) ./etc/nginx/snippets/app-proxy.conf > "$$staged"
	$(SUDO) install -D -m 0644 "$$staged" "$$snippet"
	$(RENDER) "$$source" > "$$staged"
	$(SUDO) install -D -m 0644 "$$staged" "$$site"
	$(SUDO) ln -sfn "$$site" $(NGINX_ENABLED_DIR)/$(SERVICE_NAME).conf
	# The stock default site also listens on :80 and would shadow this one.
	$(SUDO) rm -f $(NGINX_ENABLED_DIR)/default
	if ! $(SUDO) nginx -t; then
		echo "nginx rejected the config; rolling back and leaving nginx untouched."
		for installed in "$$site" "$$snippet"; do
			previous="$$backup/$$(basename "$$installed")"
			if [ -f "$$previous" ]; then
				$(SUDO) install -m 0644 "$$previous" "$$installed"
			else
				$(SUDO) rm -f "$$installed" $(NGINX_ENABLED_DIR)/$(SERVICE_NAME).conf
			fi
		done
		exit 1
	fi
	$(SUDO) systemctl reload nginx

.PHONY: deploy/tls
deploy/tls: ## Issue or extend the Let's Encrypt certificate now, then switch to HTTPS (CERTBOT_EMAIL optional)
	$(MAKE) deploy/tls-auto TLS_REQUIRED=1

# Run by every deploy. Finds which of $(SERVER_NAME) $(SERVER_ALIASES) already
# reach this server, by serving a token from the ACME webroot and fetching it
# back through each name (no outside service is asked for this host's
# address), then has certbot issue, extend (--expand) or keep the certificate
# for exactly those names. Until DNS points here, or if issuance fails, the
# site stays on HTTP and the deploy still succeeds; with TLS_REQUIRED=1
# (make deploy/tls) a failure is an error instead. Without CERTBOT_EMAIL the
# account is registered with no email, which Let's Encrypt allows; set it to
# get expiry notices.
TLS_REQUIRED ?=
.PHONY: deploy/tls-auto
deploy/tls-auto: ## Get or extend the certificate for the names that point here (run by deploy)
	fail() { echo "tls: $$1"; if [ -n "$(TLS_REQUIRED)" ]; then exit 1; fi; exit 0; }
	if ! command -v certbot >/dev/null 2>&1; then
		fail "certbot is not installed (sudo apt-get install -y certbot); staying on HTTP"
	fi
	challenges=$(ACME_WEBROOT)/.well-known/acme-challenge
	token="openlxx-$$(date +%s)-$$$$"
	$(SUDO) install -d -m 0755 "$$challenges"
	echo "$$token" | $(SUDO) tee "$$challenges/$$token" >/dev/null
	trap '$(SUDO) rm -f -- "$$challenges/$$token"' EXIT
	names=""
	for name in $(SERVER_NAME) $(SERVER_ALIASES); do
		if [ "$$(curl -fsS --max-time 10 "http://$$name/.well-known/acme-challenge/$$token" 2>/dev/null)" = "$$token" ]; then
			names="$$names $$name"
		else
			echo "tls: $$name does not reach this server yet (check its DNS A/AAAA records)"
		fi
	done
	case " $$names " in
		*" $(SERVER_NAME) "*) ;;
		*) fail "$(SERVER_NAME) must point here before a certificate can be issued; staying on HTTP" ;;
	esac
	domains=""
	for name in $$names; do domains="$$domains --domain $$name"; done
	echo "tls: certificate for$$names"
	# certonly: certbot manages the certificate and never edits nginx config.
	# --cert-name keeps one lineage named after SERVER_NAME; --expand adds names
	# that start resolving later; --keep-until-expiring makes an unchanged set a
	# no-op, so this is safe on every deploy.
	if ! $(SUDO) certbot certonly \
		--non-interactive \
		--webroot \
		--webroot-path $(ACME_WEBROOT) \
		--cert-name $(SERVER_NAME) \
		$$domains \
		$(if $(CERTBOT_EMAIL),--email $(CERTBOT_EMAIL) --no-eff-email,--register-unsafely-without-email) \
		--agree-tos \
		--expand \
		$(if $(CERTBOT_FORCE),--force-renewal,--keep-until-expiring) \
		--deploy-hook 'systemctl reload nginx'; then
		fail "certbot could not issue the certificate; staying on HTTP"
	fi
	# With the certificate in place this installs (or keeps) the HTTPS config.
	$(MAKE) deploy/nginx

.PHONY: deploy/systemd
deploy/systemd: ## Install the systemd unit and restart the service
	rendered="$$(mktemp)"
	trap 'rm -f "$$rendered"' EXIT
	$(RENDER) ./etc/systemd/app.service > "$$rendered"
	$(SUDO) install -D -m 0644 "$$rendered" $(SYSTEMD_DIR)/$(SERVICE_NAME).service
	$(SUDO) install -d -m 0755 -o $(DEPLOY_USER) $(STATE_DIR)
	if ! [ -f /etc/$(SERVICE_NAME)/$(SERVICE_NAME).env ]; then
		$(RENDER) ./etc/systemd/app.env.example > "$$rendered"
		$(SUDO) install -D -m 0640 -o $(DEPLOY_USER) \
			"$$rendered" /etc/$(SERVICE_NAME)/$(SERVICE_NAME).env
	fi
	$(SUDO) systemctl daemon-reload
	$(SUDO) systemctl enable $(SERVICE_NAME).service
	$(SUDO) systemctl restart $(SERVICE_NAME).service
	sleep 2
	if ! $(SUDO) systemctl is-active --quiet $(SERVICE_NAME).service; then
		echo "Error: $(SERVICE_NAME).service failed to start. Recent logs:"
		$(SUDO) journalctl -u $(SERVICE_NAME).service -n 50 --no-pager
		exit 1
	fi

.PHONY: deploy/status
deploy/status: ## Show service status and recent logs
	$(SUDO) systemctl status --no-pager --full $(SERVICE_NAME).service || true
	$(SUDO) journalctl -u $(SERVICE_NAME).service -n 50 --no-pager

.PHONY: deploy/logs
deploy/logs: ## Follow the service logs
	$(SUDO) journalctl -u $(SERVICE_NAME).service -f

.PHONY: deploy/doctor
deploy/doctor: ## Check that this host can be deployed to
	failed=0
	check() { \
		if eval "$$2" >/dev/null 2>&1; then \
			echo "  ok    $$1"; \
		else \
			echo "  FAIL  $$1 -> $$3"; \
			failed=1; \
		fi; \
	}
	echo "Deploy target: $(DEPLOY_USER)@$$(hostname) $(DEPLOY_DIR) (branch $(DEPLOY_BRANCH))"
	check "git checkout" "git -C $(DEPLOY_DIR) rev-parse --git-dir" \
		"clone the repo to $(DEPLOY_DIR) first"
	check "node found ($(NODE_BIN))" "[ -x '$(NODE_BIN)' ]" \
		"run 'make setup/js' to install Node $(NODE_VERSION) via nvm, or pass NODE_BIN=/path/to/node"
	check "npm found" "command -v $(JS_EXEC)" \
		"run 'make setup/js'; $(JS_EXEC) ships with Node"
	check "systemd available" "command -v systemctl" \
		"this deployment needs a systemd host"
	check "nginx installed" "command -v nginx" \
		"install nginx, e.g. 'sudo apt-get install -y nginx'"
	check "certbot installed" "command -v certbot" \
		"install certbot, e.g. 'sudo apt-get install -y certbot' (etc/bootstrap.sh does)"
	check "curl installed" "command -v curl" \
		"install curl, e.g. 'sudo apt-get install -y curl' (etc/bootstrap.sh does)"
	check "passwordless sudo" "$(SUDO) -n true" \
		"grant NOPASSWD sudo to $(DEPLOY_USER) so CD can run unattended"
	check "unit template" "[ -f ./etc/systemd/app.service ]" \
		"run make from the repo root"
	check "nginx template" "[ -f ./etc/nginx/app.conf ]" \
		"run make from the repo root"
	# The council database, checked with the settings the service will read.
	if ! $(SUDO) grep -q '^DB_CONNECTION_STRING=.' $(DB_ENV_FILE) 2>/dev/null; then \
		echo "  FAIL  council database settings ($(DB_ENV_FILE)) -> add the DB_CONNECTION_STRING and DB_CA_CERTIFICATE repository secrets (Settings > Secrets and variables > Actions), then rerun the Continuous Deployment workflow"; \
		failed=1; \
	elif ! openssl x509 -in $(DB_CA_FILE) -noout >/dev/null 2>&1; then \
		echo "  FAIL  council database CA certificate ($(DB_CA_FILE)) -> set the DB_CA_CERTIFICATE secret to the PEM text of the cluster's CA certificate (DigitalOcean: the database's Overview, Download CA certificate), then redeploy"; \
		failed=1; \
	elif ! [ -d ./node_modules/pg ]; then \
		echo "  FAIL  council database connection -> run '$(JS_EXEC) ci' first"; \
		failed=1; \
	else \
		echo "  ok    council database settings ($(DB_ENV_FILE), $(DB_CA_FILE))"; \
		$(WITH_DB) $(JS_EXEC) run --silent council:db -- doctor --pending-ok || failed=1; \
	fi
	# AI suggestions (#260) are optional: a missing key is only a note.
	if $(SUDO) grep -qs '^ANTHROPIC_API_KEY=.' $(AI_ENV_FILE) /etc/$(SERVICE_NAME)/$(SERVICE_NAME).env; then \
		echo "  ok    ANTHROPIC_API_KEY set (AI suggestions on /review/)"; \
	else \
		echo "  note  ANTHROPIC_API_KEY is unset, so AI suggestions on /review/ are off; to turn them on, add the ANTHROPIC_API_KEY secret to the prod environment (Settings > Environments) and rerun the Continuous Deployment workflow"; \
	fi
	if [ "$(SERVER_NAME)" = "_" ] || [ "$(SERVER_NAME)" = "example.com" ]; then \
		echo "  note  SERVER_NAME is '$(SERVER_NAME)', a placeholder; pass your own hostname to serve TLS"; \
	elif [ -f $(CERT_DIR)/fullchain.pem ]; then \
		echo "  ok    TLS certificate for $(SERVER_NAME)"; \
	else \
		echo "  note  no certificate for $(SERVER_NAME); serving HTTP only (see 'make deploy/tls')"; \
	fi
	if [ "$$failed" -ne 0 ]; then \
		echo "Deploy prerequisites are missing; fix the FAIL lines above."; \
		exit 1; \
	fi
	echo "Ready to deploy."

##@ Helpers

.PHONY: help
help: ## Display this help
	awk 'BEGIN {FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n"} /^[a-zA-Z0-9_\/-]+:.*?##/ { printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2 } /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) } ' $(MAKEFILE_LIST)

env-%: ## Check if env var is defined
	if [ -z "$($*)" ]; then \
		echo "Error: Environment variable '$*' is not set."; \
		exit 1; \
	fi
