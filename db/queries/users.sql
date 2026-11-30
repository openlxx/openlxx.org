-- name: CreateUser :one
INSERT INTO users (display_name, password_hash, role, cc0_agreed_at)
VALUES ($1, $2, $3, now())
RETURNING *;

-- name: GetUserByDisplayName :one
SELECT * FROM users
WHERE lower(display_name) = lower(sqlc.arg(display_name));
