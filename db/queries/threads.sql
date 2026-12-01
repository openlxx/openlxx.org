-- Comment threads (#120). Anchors are checked in src/council/anchors.ts.

-- A thread and its first comment, in one statement.
-- name: CreateThread :one
WITH thread AS (
  INSERT INTO threads (ref, layer, first, last, version, quote, creator)
  VALUES (
    sqlc.arg(ref), sqlc.arg(layer), sqlc.narg(first), sqlc.narg(last), sqlc.narg(version),
    sqlc.arg(quote), sqlc.arg(author)
  )
  RETURNING id
)
INSERT INTO comments (thread, author, body)
SELECT id, sqlc.arg(author), sqlc.arg(body) FROM thread
RETURNING thread;

-- A reply, only to a thread on the verse REF.
-- name: AddComment :one
INSERT INTO comments (thread, author, body)
SELECT t.id, sqlc.arg(author), sqlc.arg(body) FROM threads t
WHERE t.id = sqlc.arg(thread) AND t.ref = sqlc.arg(ref)
RETURNING comments.id;

-- Resolves the thread as BY, or reopens it when BY is null.
-- name: SetResolved :one
UPDATE threads
SET resolved_at = CASE WHEN sqlc.narg(by)::integer IS NULL THEN NULL ELSE now() END,
    resolved_by = sqlc.narg(by)::integer
WHERE id = sqlc.arg(thread) AND ref = sqlc.arg(ref)
RETURNING id;

-- The threads on the given verses, oldest first.
-- name: ListThreads :many
SELECT t.id, t.ref, t.layer, t.first, t.last, t.version, t.quote,
       c.display_name AS creator, t.created_at, t.resolved_at,
       r.display_name AS resolver
FROM threads t
JOIN users c ON c.id = t.creator
LEFT JOIN users r ON r.id = t.resolved_by
WHERE t.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY t.id;

-- Every comment on the threads of one verse, oldest first.
-- name: ListComments :many
SELECT m.id, m.thread, u.display_name AS author, m.body, m.created_at
FROM comments m
JOIN threads t ON t.id = m.thread
JOIN users u ON u.id = m.author
WHERE t.ref = sqlc.arg(ref)
ORDER BY m.id;
