-- migrate:up
-- A readable version's alignment to the Greek (#199, epic #198): groups that
-- each pair Greek words (their n, as in gsb.sqlite) with readable words
-- (numbered from 1, as src/council/anchors.ts readableWords counts them). A
-- group with no Greek words is supplied English. The alignment is part of the
-- version: its groups are written in the transaction that saves the version
-- and never change, so an approval points at one text and one alignment.
-- Changing only the alignment saves a new version with the same text.
--
-- ALIGNED is whether the alignment covers every Greek word of the verse and
-- every readable word (src/council/alignment.ts coverage), worked out by the
-- server when the version is saved; versions saved before this have none.
ALTER TABLE versions ADD COLUMN aligned boolean NOT NULL DEFAULT false;

CREATE TABLE alignment_groups (
  ref text NOT NULL,
  number integer NOT NULL,
  -- The group's place in the version's alignment, from 0.
  ord integer NOT NULL CHECK (ord >= 0),
  greek integer[] NOT NULL,
  readable integer[] NOT NULL CHECK (cardinality(readable) > 0),
  -- The Greek words' lemmas (a word with none: =its form) and their forms,
  -- in Greek order, space-separated; null for supplied English. Suggestions
  -- (#201) look groups up by them.
  lemmas text,
  forms text,
  -- The readable words, in their order.
  english text NOT NULL,
  PRIMARY KEY (ref, number, ord),
  FOREIGN KEY (ref, number) REFERENCES versions (ref, number),
  CHECK ((cardinality(greek) = 0) = (lemmas IS NULL)),
  CHECK ((lemmas IS NULL) = (forms IS NULL))
);

CREATE INDEX alignment_groups_lemmas ON alignment_groups (lemmas) WHERE lemmas IS NOT NULL;

-- A group is added only with its version, in the same transaction.
CREATE FUNCTION alignment_with_its_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM versions v
    WHERE v.ref = NEW.ref AND v.number = NEW.number AND v.xmin = pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION 'an alignment is saved with its version: save a new version to change it';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER alignment_with_its_version BEFORE INSERT ON alignment_groups
FOR EACH ROW EXECUTE FUNCTION alignment_with_its_version();

CREATE TRIGGER alignment_is_permanent BEFORE UPDATE OR DELETE ON alignment_groups
FOR EACH ROW EXECUTE FUNCTION versions_are_permanent();

CREATE TRIGGER alignment_is_not_truncated BEFORE TRUNCATE ON alignment_groups
FOR EACH STATEMENT EXECUTE FUNCTION versions_are_permanent();

-- migrate:down
DROP TABLE alignment_groups;
DROP FUNCTION alignment_with_its_version();
ALTER TABLE versions DROP COLUMN aligned;
