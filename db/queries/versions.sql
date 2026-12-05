-- Readable versions (#118). Saving is src/council/versions.ts saveVersion.

-- The next version, numbered after the newest. Two saves racing for the same
-- number: the second inserts nothing and saveVersion tries again.
-- ALIGNED: whether ALIGNMENT, written by InsertAlignment in the same
-- transaction, is complete (src/council/alignment.ts coverage).
-- name: InsertVersion :one
INSERT INTO versions (ref, number, text, author, aligned)
SELECT sqlc.arg(ref), coalesce(max(number), 0) + 1, sqlc.arg(text), sqlc.arg(author), sqlc.arg(aligned)
FROM versions WHERE ref = sqlc.arg(ref)
ON CONFLICT (ref, number) DO NOTHING
RETURNING number;

-- name: NewestVersion :one
SELECT number, text, aligned FROM versions WHERE ref = $1 ORDER BY number DESC LIMIT 1;

-- Every version of the given verses, oldest first.
-- name: ListVersions :many
SELECT v.ref, v.number, v.text, u.display_name AS author, v.created_at, v.aligned
FROM versions v
JOIN users u ON u.id = v.author
WHERE v.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY v.ref, v.number;

-- A new version's alignment (#199): GROUPS is a JSON array of
-- {greek, readable, lemmas, forms, english} (src/council/alignment.ts
-- StoredGroup). Only in the transaction that inserted the version.
-- name: InsertAlignment :exec
INSERT INTO alignment_groups (ref, number, ord, greek, readable, lemmas, forms, english)
SELECT sqlc.arg(ref), sqlc.arg(number), g.ord - 1,
       ARRAY(SELECT jsonb_array_elements_text(g.value->'greek')::int),
       ARRAY(SELECT jsonb_array_elements_text(g.value->'readable')::int),
       g.value->>'lemmas', g.value->>'forms', g.value->>'english'
FROM jsonb_array_elements(sqlc.arg(groups)::jsonb) WITH ORDINALITY AS g (value, ord);

-- The alignment of every version of the given verses, in order.
-- name: ListAlignment :many
SELECT ref, number, greek, readable FROM alignment_groups
WHERE ref = ANY(sqlc.arg(refs)::text[])
ORDER BY ref, number, ord;
