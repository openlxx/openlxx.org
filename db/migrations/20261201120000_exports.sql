-- migrate:up
-- Exports (#126): a book whose every verse has an accepted version is written
-- into data/translation/ by `npm run council:export`, which records it here.
-- ACCEPTANCE is the newest acceptance the export included; an acceptance on
-- the book with a higher id came after it, so the book needs exporting again.
CREATE TABLE exports (
  book text PRIMARY KEY,
  acceptance integer NOT NULL REFERENCES acceptances (id),
  exported_at timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE exports;
