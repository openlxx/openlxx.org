-- migrate:up
-- Comment threads (#120) on a whole verse, or on one word or a range of
-- words in one layer. The anchor, by layer:
--   verse     no words: first, last and version are null.
--   greek     the Greek word numbers first..last (the address <ref>#<n>).
--   literal   a Greek word number in the first chosen literal segment and
--             one in the last, since the segments are renumbered on every
--             regeneration but keep the Greek words they translate.
--   readable  words first..last (from 1) of the verse's version VERSION.
-- QUOTE is the words as they were when the thread was started, so a thread
-- still reads correctly after the text under it changes.
CREATE TABLE threads (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref text NOT NULL,
  layer text NOT NULL CHECK (layer IN ('verse', 'greek', 'literal', 'readable')),
  first integer CHECK (first > 0),
  last integer,
  version integer,
  quote text NOT NULL,
  creator integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Set while the thread is resolved; reopening clears both.
  resolved_at timestamptz,
  resolved_by integer REFERENCES users (id),
  FOREIGN KEY (ref, version) REFERENCES versions (ref, number),
  CHECK ((layer = 'verse') = (first IS NULL) AND (first IS NULL) = (last IS NULL)),
  -- Literal segments follow English order, so a literal range can end on an
  -- earlier Greek word than it starts on.
  CHECK (layer = 'literal' OR last >= first),
  CHECK ((layer = 'readable') = (version IS NOT NULL)),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);

CREATE INDEX threads_ref ON threads (ref);

-- The thread's first comment is the one it was started with. Plain text.
CREATE TABLE comments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread integer NOT NULL REFERENCES threads (id),
  author integer NOT NULL REFERENCES users (id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX comments_thread ON comments (thread);

-- migrate:down
DROP TABLE comments;
DROP TABLE threads;
