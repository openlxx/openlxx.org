-- migrate:up
-- Council members and admins (#89). Later issues add their own tables in
-- migrations of their own; nothing here is edited once it has shipped.
CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('member', 'admin')),
  active boolean NOT NULL DEFAULT true,
  cc0_agreed_at timestamptz NOT NULL,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Members sign in by display name, so "Anna" and "anna" are the same name.
CREATE UNIQUE INDEX users_display_name_key ON users (lower(display_name));

-- migrate:down
DROP TABLE users;
