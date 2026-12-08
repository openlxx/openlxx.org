# Agent instructions

OpenLXX makes the Greek Source Bible (GSB): a new English translation of the
Septuagint, the Greek Old Testament, made from our own transcription of
Swete's edition, with every word tagged and every decision recorded. It is
published at [openlxx.org](https://openlxx.org).

**Working on anything under `data/`, or on the translation at all? Read
[`data/AGENTS.md`](data/AGENTS.md) in full first.** It holds the owner's
standing rules (public-domain-only sources, the literal layer, verse
numbering, names, review workflow). They are not repeated here and are not to
be relitigated.

## Layout

- `data/`: the translation and its data, CC0. YAML and TSV; each YAML file
  is checked against its schema in `data/schema/`. Formats in
  [`data/README.md`](data/README.md), rules in `data/AGENTS.md`.
- `src/gsb/`: the data tooling, one `*-cli.ts` or script per `npm run gsb:*`,
  with Vitest tests beside each file.
- `src/`: the Express server (`src/main.ts`). It serves the prerendered site,
  `/search/`, `/review/` and `/audio/word/`.
- `src/council/`: the review council (#89): accounts and sessions
  (`auth.ts`), versions, approvals and acceptance, threads, needs attention,
  and the `council:db`, `council:admin` and `council:export` CLIs. Its
  queries are generated into `src/council/queries/` from `db/queries/*.sql`;
  its schema is `db/migrations/`. The local Postgres runs from `compose.yaml`.
- `web/`: the React site. Pages in `web/src/`, their data loaders in
  `web/*.ts`, prerendered by `web/prerender.ts` from `build/gsb/gsb.sqlite`.
- `etc/`: the server bootstrap and the nginx and systemd templates
  (`@PLACEHOLDER@` tokens filled from the `Makefile`).
- `.claude/skills/`: our skills (`gsb-transcribe`, `gsb-translate`) and the
  vendored `better-*` design skills; see
  [its README](.claude/skills/README.md) and
  [VENDORED.md](.claude/skills/VENDORED.md).
- `build/`: generated and gitignored: `gsb/gsb.sqlite`, the server, and the
  site in `web/`.

## Commands

Run `make` for the main targets. Every `make` target runs an npm script;
every CLI prints its usage with `--help` (e.g. `npm run gsb:literal -- --help`).

```sh
make setup        # nvm, Node from .nvmrc, dependencies
make build        # the database (make gsb/db), the server and the site
make test         # Vitest: the tools, the site and the checks on data/
make check        # npm run lint (eslint, types, prettier, markdown)
                  # and make check/data
make check/data   # every YAML data file against its schema
make fix          # npm run fix: eslint --fix, prettier and markdownlint --fix
```

The GSB data targets (details and when to use each in `data/AGENTS.md`):

```sh
make gsb/fetch          # download the pinned sources
make gsb                # rebuild data/greek, reports and lexicon
make gsb/check          # fail if the committed generated data is stale
make gsb/lint           # translation files and concordance
make gsb/literal        # regenerate the literal layer
make gsb/literal/check  # check the literal data and generated text
make gsb/uses LEMMA=ἀρχή
make gsb/kaige          # #222 rule 3: the kaige style markers per chapter
make gsb/db             # build/gsb/gsb.sqlite (npm run gsb:db -- doctor)
make gsb/audio          # word audio (espeak-ng, ffmpeg)
make gsb/audio/check    # fail if the audio is stale
make gsb/swete/status   # Swete pages done and missing
make gsb/swete/doctor   # ffmpeg, Tesseract and the grc model
make gsb/swete/merge    # merge the pages (coordinator only; see gsb-transcribe)
```

The council database (Postgres; details in
[README.md](README.md#the-council-database)):

```sh
make db/up        # start the local database (compose.yaml)
make db/migrate   # apply db/migrations/ (dbmate)
make db/doctor    # npm run council:db -- doctor
make db/reset     # drop and re-migrate the local database
make db/generate  # sqlc: db/queries/ -> src/council/queries/ (committed)
npm run council:admin -- invite --role admin  # a join link for a local admin
npm run council:export -- <book>  # an accepted book into data/translation/ (#126)
npm run council:export -- status  # exported books, and which need it again
```

The council tests (`npx vitest run src/council src/lib web`) need the local
database up and migrated.

The site locally:

```sh
npm run dev:web   # the site alone, with live reload
npm run build     # the server and the site, once the database exists
```

The owner runs the server (`make run`); do not start one unless asked.

New CLIs follow the same conventions: `--help` and no arguments show usage,
a missing prerequisite names the command that fixes it, and anything with real
setup gets a `doctor` subcommand (`make deploy/doctor`,
`npm run gsb:db -- doctor`, `make gsb/swete/doctor`).

## Conventions

- **Commits:** `git commit -s`, conventional-commit style. The
  `prepare-commit-msg` hook prefixes `type(issue):` from the branch name
  (`feat/61-layer-controls` gives `feat(61):`), so write the subject without
  a type. Never skip hooks.
- **No AI attribution:** no "Generated with", no `Co-Authored-By` for an
  agent, no session links, in commits, PRs or issues.
- **Git authority:** do not commit or push unless asked.
- **Branches:** `<type>/<issue>-<slug>`, e.g. `fix/57-stream-prerender`.
- **PRs:** fill in [the template](.github/pull_request_template.md) (what, why,
  how tested) and link the issue (`Closes #N`). Split multi-part work into a
  stack with `gh stack`. PRs are squash-merged; the owner merges.
- **Spelling:** American, in prose and identifiers.
- **Licenses:** data CC0, code MIT-0, and every source public domain or CC0
  (see [CONTRIBUTING.md](CONTRIBUTING.md) and rule 1 in `data/AGENTS.md`).
- **TypeScript:** immutable by default: `const`, `readonly`, no mutation the
  algorithm does not need.
- **Dependencies:** ask before adding one.
- **Formatting:** prettier and markdownlint run on everything but `data/` and
  `.claude/skills/`; leave those as they are.

## Deploy

A push to `main` deploys: [`cd.yml`](.github/workflows/cd.yml) SSHes to the
server and runs `make deploy`, which syncs, installs Node, runs
`deploy/doctor`, builds the database and site in `tmp/build/` and swaps it in
for `build/` only if the whole build succeeded. CI (`ci.yml`: build and test;
`check.yml`: format and `make check`) runs on every PR.

The server is small. Each Node build step is capped at `DEPLOY_HEAP` (512 MB),
and every page is prerendered at build time, so a build step over the whole
Old Testament must stream (one book at a time, as in #57), never hold it all
in memory. The full deploy story is in [README.md](README.md#deployment).

## The site

Routes: `/` home, `/read/<book>/<chapter>/` the reading text (approved
readable verses only, no controls, #161), `/study/<book>/<chapter>/` the
Greek beside the literal and the approved readable English, with the layer
options and shortcuts (and `chapter.json`; both are prerendered, and the
server renders a chapter again when the council has accepted a verse in it),
`/concordance/`, `/search/` (server-rendered), `/listen/`, `/data/` (the
database download), `/api/v1/` (the JSON read and search API, `src/lib/api.ts`,
documented in README.md) and `/mcp/` (the MCP endpoint over it, `src/lib/mcp.ts`;
a browser's GET gets the page on how to connect).

The council's pages, all server-rendered under `/review/` (text from
`gsb.sqlite`, council state from Postgres):

- `/review/` the hub and progress by book, `/review/<book>/` by chapter;
- `/review/<book>/<chapter>/` and `/review/<book>/<chapter>/<verse>/`: the
  Greek, literal and readable layers, and on the verse page its versions,
  approvals and threads, with the forms that change them;
- `/review/attention/` needs attention (members), `/review/members/` the
  admin page (admins), and the account pages `sign-in/`, `sign-out/`,
  `account/`, `join/<token>` and `reset/<token>`.

Anyone can read them; only signed-in members write. A council write goes
through `councilAuth()` (CSRF, session) and `requireMember` or
`...requireAdmin`.

- A new kind of page is a variant in `web/src/page.ts` and a case in
  `web/src/App.tsx`, rendered inside
  `web/src/Layout.tsx`; style with the tokens in `web/src/styles.css`, not new
  colors or sizes.
- Verse ids (#67): a verse's id is its English Bible number,
  `verses.english_ref` with hyphens (`#psalm-23-1`, `#nehemiah-4-1`), the
  same ids as the KJV and BSB pages. Where Swete's own number differs it is
  an id too, `lxx-<slug>-<chapter>-<verse>` (`#lxx-psalm-22-1`,
  `#lxx-esther-a-1`), and a verse with no English number (a psalm title,
  Dan 3:24-90) has only that one. The other numbers show small under the
  verse number, and a chapter numbered otherwise in English says so in its
  heading ("Psalms 22 (Hebrew 23)"); `verseNumbers` in `web/src/page.ts`.
- JavaScript is required (#171). Pages and forms may depend on it; do not
  build or keep no-JavaScript fallbacks. `/read/` and `/study/` stay
  prerendered (and the rest of the site with them) for speed and search
  engines, but their interactive parts need JavaScript.
- Accessibility and design: keep clear of the findings in #13, and review UI
  work with the vendored skills (`better-interface` and the `better-*` family).
- The "Why do this?" wording in `web/src/Home.tsx` is the owner's; do not
  reword it.

## Work tracking

Work is tracked in [GitHub issues](https://github.com/openlxx/openlxx.org/issues),
not beads (old `ursinia-vff.NN` ids in notes are history). To pick up work:
`gh issue list -R openlxx/openlxx.org`, read the issue and its comments, check
for an open PR on it, branch `<type>/<issue>-<slug>` from `main`, and put
findings and handoff state in the issue. File an issue for anything left
undone.

## What's next

`gh issue list -R openlxx/openlxx.org` is the current list. As of this
writing:

- **Done:** #63 typed data; #13 the design audit; the Psalms of Solomon,
  transcribed with its literal layer; the review council (#113–#125,
  #145).
- **Council, later** (#89 stays open for these): #127 email; the first real
  export of an accepted book (#126, the owner's step).
- **Data and translation:** #66 transcribe the remaining deuterocanon, then
  its literal layer; #67 references where LXX numbering differs; #69–#71
  Swete tooling and literal cleanup; #72–#84 literal generator rule faults by
  book; #88 Psalms poetry lines and titles.
- **Owner reviews** (agents prepare, the owner decides): #68 Swete numbering
  and readings, #86 glosses and names.
- **Parked:** #90 the New Testament.
- **Low priority:** #131 the public API and MCP endpoint (#132–#134).
