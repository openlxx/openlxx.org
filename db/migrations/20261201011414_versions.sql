-- migrate:up
-- Readable versions (#118): each save of a verse's readable English is a new
-- row, numbered v1, v2, ... within the verse. A version is never changed or
-- deleted: approvals (#119) and readable threads (#120) point at them.
CREATE TABLE versions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- The verse, as in gsb.sqlite and data/: 'gen.1.1'.
  ref text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 2000),
  author integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ref, number)
);

CREATE FUNCTION versions_are_permanent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'readable versions are never changed or deleted: save a new one';
END
$$;

CREATE TRIGGER versions_are_permanent BEFORE UPDATE OR DELETE ON versions
FOR EACH ROW EXECUTE FUNCTION versions_are_permanent();

CREATE TRIGGER versions_are_not_truncated BEFORE TRUNCATE ON versions
FOR EACH STATEMENT EXECUTE FUNCTION versions_are_permanent();

-- migrate:down
DROP TABLE versions;
DROP FUNCTION versions_are_permanent();
