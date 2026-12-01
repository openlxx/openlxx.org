-- migrate:up
-- Council accounts (#115): invite links, password reset links and sessions.
-- Every token is random and only its SHA-256 is stored (src/council/auth.ts).

-- An invite link works once, for 7 days. Admins make them (#116).
CREATE TABLE invites (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('member', 'admin')),
  -- Who the link is for, seen only by admins.
  note text NOT NULL DEFAULT '',
  -- Null for the first admin's invite, which comes from the command line.
  invited_by integer REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A reset link works once, for 3 days.
CREATE TABLE password_resets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  user_id integer NOT NULL REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Sessions live here so a restart signs no one out.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id ON sessions (user_id);

-- migrate:down
DROP TABLE sessions;
DROP TABLE password_resets;
DROP TABLE invites;
