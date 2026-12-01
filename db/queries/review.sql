-- The review pages (#117).

-- name: CountActiveMembers :one
SELECT count(*)::integer AS members FROM users WHERE active;
