-- migrate:up
-- Greek word numbers with thousandths (#452): a word our text puts in after
-- Swete's word 3 is 3.001 (textWordNumber in src/gsb/translation.ts), so the
-- columns that hold them take a fraction: a thread's first and last word, and
-- a group's Greek words. Every other number stays an integer. double
-- precision and not numeric: node-postgres reads it as a number, and its
-- shortest text, which Postgres sends, is the same number again.
--
-- Safe under the build that serves while this runs: every whole number stays
-- itself and reads as the same number, whole numbers written to these columns
-- are cast by the assignment, and the checks (first > 0, last >= first,
-- cardinality) hold as they did. No view or index uses the columns, and a
-- rewrite of alignment_groups fires none of its triggers.
ALTER TABLE threads
  ALTER COLUMN first TYPE double precision,
  ALTER COLUMN last TYPE double precision;

ALTER TABLE alignment_groups ALTER COLUMN greek TYPE double precision[];

-- migrate:down
-- A word put in goes to the word of Swete's before it: 3.001 becomes 3.
ALTER TABLE alignment_groups ALTER COLUMN greek TYPE integer[];

ALTER TABLE threads
  ALTER COLUMN first TYPE integer,
  ALTER COLUMN last TYPE integer;
