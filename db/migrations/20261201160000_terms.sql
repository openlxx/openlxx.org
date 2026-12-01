-- migrate:up
-- The council's terms (#176): a member agrees to them when joining. Members
-- who joined before the terms existed have nulls; TERMS_VERSION in
-- src/council/accounts.ts says which wording a member agreed to.
ALTER TABLE users
  ADD COLUMN terms_agreed_at timestamptz,
  ADD COLUMN terms_version text,
  ADD CONSTRAINT users_terms_agreed CHECK ((terms_agreed_at IS NULL) = (terms_version IS NULL));

-- migrate:down
ALTER TABLE users
  DROP CONSTRAINT users_terms_agreed,
  DROP COLUMN terms_version,
  DROP COLUMN terms_agreed_at;
