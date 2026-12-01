-- Invite links, reset links and sessions (#115). Tokens are looked up by
-- their SHA-256; a link is spent by the UPDATE that marks it used, so two
-- requests racing with one link cannot both succeed.

-- name: CreateInvite :one
INSERT INTO invites (token_hash, role, note, invited_by, expires_at)
VALUES ($1, $2, $3, $4, now() + interval '7 days')
RETURNING *;

-- name: GetInvite :one
SELECT i.role, u.display_name AS invited_by_name
FROM invites i
LEFT JOIN users u ON u.id = i.invited_by
WHERE i.token_hash = $1 AND i.used_at IS NULL AND i.expires_at > now();

-- Spends the invite and makes its account in one statement: when the name is
-- taken, the insert fails and the invite stays unspent.
-- name: JoinWithInvite :one
WITH invite AS (
  UPDATE invites SET used_at = now()
  WHERE token_hash = sqlc.arg(token_hash) AND used_at IS NULL AND expires_at > now()
  RETURNING role
)
INSERT INTO users (display_name, password_hash, role, cc0_agreed_at, terms_agreed_at, terms_version)
SELECT sqlc.arg(display_name), sqlc.arg(password_hash), invite.role, now(), now(),
  sqlc.arg(terms_version)::text
FROM invite
RETURNING id, display_name, role;

-- name: CreatePasswordReset :one
INSERT INTO password_resets (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + interval '3 days')
RETURNING *;

-- name: GetPasswordReset :one
SELECT u.display_name
FROM password_resets r
JOIN users u ON u.id = r.user_id
WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.active;

-- Spends the link, sets the password and ends the member's other sessions.
-- name: ResetPassword :one
WITH reset AS (
  UPDATE password_resets r SET used_at = now()
  FROM users u
  WHERE r.token_hash = sqlc.arg(token_hash) AND r.used_at IS NULL AND r.expires_at > now()
    AND u.id = r.user_id AND u.active
  RETURNING r.user_id
), ended AS (
  DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM reset)
)
UPDATE users SET password_hash = sqlc.arg(password_hash)
FROM reset
WHERE users.id = reset.user_id
RETURNING users.id, users.display_name, users.role;

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + interval '30 days');

-- A deactivated member's sessions stop working at once: the user must be active.
-- name: GetSessionUser :one
UPDATE users u SET last_seen_at = now()
FROM sessions s
WHERE s.token_hash = $1 AND s.user_id = u.id AND s.expires_at > now() AND u.active
RETURNING u.id, u.display_name, u.role;

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = $1;
