-- Readable versions (#118). Saving is src/council/versions.ts saveVersion.

-- The next version, numbered after the newest. Two saves racing for the same
-- number: the second inserts nothing and saveVersion tries again.
-- ALIGNED: whether ALIGNMENT, written by InsertAlignment in the same
-- transaction, is complete (src/council/alignment.ts coverage). FROM_AI:
-- started from an AI suggestion (#260).
-- name: InsertVersion :one
INSERT INTO versions (ref, number, text, author, aligned, from_ai)
SELECT sqlc.arg(ref), coalesce(max(number), 0) + 1, sqlc.arg(text), sqlc.arg(author), sqlc.arg(aligned),
       sqlc.arg(from_ai)
FROM versions WHERE ref = sqlc.arg(ref)
ON CONFLICT (ref, number) DO NOTHING
RETURNING number;

-- name: NewestVersion :one
SELECT number, text, aligned FROM versions WHERE ref = $1 ORDER BY number DESC LIMIT 1;

-- Every version of the given verses, oldest first.
-- name: ListVersions :many
SELECT v.ref, v.number, v.text, u.display_name AS author, v.created_at, v.aligned, v.from_ai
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
       ARRAY(SELECT jsonb_array_elements_text(g.value->'greek')::double precision),
       ARRAY(SELECT jsonb_array_elements_text(g.value->'readable')::int),
       g.value->>'lemmas', g.value->>'forms', g.value->>'english'
FROM jsonb_array_elements(sqlc.arg(groups)::jsonb) WITH ORDINALITY AS g (value, ord);

-- The alignment of every version of the given verses, in order.
-- name: ListAlignment :many
SELECT ref, number, greek, readable FROM alignment_groups
WHERE ref = ANY(sqlc.arg(refs)::text[])
ORDER BY ref, number, ord;

-- Suggestions (#201): how the council rendered the Greek KEYS (lemma
-- sequences, src/council/suggestions.ts) in the aligned version each verse
-- other than REF has accepted, by Greek forms and English, with how many
-- verses and the first few. Only accepted verses feed it (#198); the lemmas
-- index finds the groups, never every alignment.
-- name: ListRenderings :many
SELECT g.lemmas::text AS lemmas, g.forms::text AS forms, g.english,
       count(DISTINCT g.ref)::int AS uses,
       (array_agg(DISTINCT g.ref ORDER BY g.ref))[1:5]::text[] AS refs
FROM alignment_groups g
JOIN versions v ON v.ref = g.ref AND v.number = g.number AND v.aligned
WHERE g.lemmas = ANY(sqlc.arg(keys)::text[]) AND g.ref <> sqlc.arg(ref)
  AND g.number = (SELECT c.number FROM acceptances c WHERE c.ref = g.ref ORDER BY c.id DESC LIMIT 1)
GROUP BY g.lemmas, g.forms, g.english
ORDER BY count(DISTINCT g.ref) DESC, g.english;
