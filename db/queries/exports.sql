-- Exports (#126): src/council/export.ts.

-- Each verse's accepted version and its text, whether it is aligned (#200),
-- with the acceptance's id and, when an admin forced it, the public reason.
-- name: ListAcceptedText :many
SELECT DISTINCT ON (a.ref) a.id, a.ref, a.number, a.reason, v.text, v.aligned
FROM acceptances a
JOIN versions v ON v.ref = a.ref AND v.number = a.number
WHERE a.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY a.ref, a.id DESC;

-- The comments of the resolved threads on the given verses, oldest first.
-- name: ListResolvedComments :many
SELECT t.id AS thread, t.ref, t.layer, t.first, t.quote, m.body
FROM threads t
JOIN comments m ON m.thread = t.id
WHERE t.ref = ANY(sqlc.arg(refs)::text[]) AND t.resolved_at IS NOT NULL
ORDER BY t.id, m.id;

-- name: MarkExported :exec
INSERT INTO exports (book, acceptance) VALUES (sqlc.arg(book), sqlc.arg(acceptance))
ON CONFLICT (book) DO UPDATE SET acceptance = excluded.acceptance, exported_at = now();

-- Every exported book, with how many acceptances on it came after its export.
-- name: ListExports :many
SELECT e.book, e.exported_at,
       (SELECT count(*) FROM acceptances a
        WHERE a.id > e.acceptance AND a.ref LIKE e.book || '.%')::int AS newer
FROM exports e
ORDER BY e.book;
