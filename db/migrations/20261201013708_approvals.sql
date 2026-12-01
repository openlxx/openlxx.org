-- migrate:up
-- Approvals and acceptance (#119). A member approves a version, not a verse:
-- one approval per member per verse, which approving another version moves.
-- Approvals on an older version stay when a newer one is saved.
CREATE TABLE approvals (
  ref text NOT NULL,
  user_id integer NOT NULL REFERENCES users (id),
  number integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ref, user_id),
  FOREIGN KEY (ref, number) REFERENCES versions (ref, number)
);

-- Acceptance is a recorded event: a row when every active member approves
-- one version (src/council/approvals.ts), or when an admin accepts it with a
-- public reason. A verse's newest row is its accepted version; it stays until
-- another version is accepted, whoever withdraws or joins afterwards.
CREATE TABLE acceptances (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref text NOT NULL,
  number integer NOT NULL,
  -- The admin who accepted it without full approval, and why; both null when
  -- the council approved it unanimously.
  forced_by integer REFERENCES users (id),
  reason text CHECK (length(reason) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (ref, number) REFERENCES versions (ref, number),
  CHECK ((forced_by IS NULL) = (reason IS NULL))
);

CREATE INDEX acceptances_ref ON acceptances (ref, id DESC);

-- migrate:down
DROP TABLE acceptances;
DROP TABLE approvals;
