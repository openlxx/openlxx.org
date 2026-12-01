-- Readable versions (#118). Saving is src/council/versions.ts saveVersion.

-- The next version, numbered after the newest. Two saves racing for the same
-- number: the second inserts nothing and saveVersion tries again.
-- name: InsertVersion :one
INSERT INTO versions (ref, number, text, author)
SELECT sqlc.arg(ref), coalesce(max(number), 0) + 1, sqlc.arg(text), sqlc.arg(author)
FROM versions WHERE ref = sqlc.arg(ref)
ON CONFLICT (ref, number) DO NOTHING
RETURNING number;

-- name: NewestVersion :one
SELECT number, text FROM versions WHERE ref = $1 ORDER BY number DESC LIMIT 1;

-- Every version of the given verses, oldest first.
-- name: ListVersions :many
SELECT v.ref, v.number, v.text, u.display_name AS author, v.created_at
FROM versions v
JOIN users u ON u.id = v.author
WHERE v.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY v.ref, v.number;
