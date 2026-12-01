-- Needs attention (#121), from the attention view (db/migrations).

-- The header's count, on every review page a member loads.
-- name: CountAttention :one
SELECT count(*)::int AS items FROM attention WHERE user_id = $1;

-- Everything that needs the member, newest first within each kind. WHO is
-- who wrote the new comments, or the newest version; APPROVALS the active
-- members' approvals on the newest version.
-- name: ListAttention :many
SELECT a.kind::text AS kind, a.ref::text AS ref, a.thread, a.number, a.approved,
       a.at::timestamptz AS at, t.layer, t.quote,
       coalesce(CASE WHEN a.kind = 'thread' THEN (
         SELECT string_agg(DISTINCT u.display_name, ', ') FROM comments m
         JOIN users u ON u.id = m.author
         WHERE m.thread = a.thread AND m.author <> a.user_id AND m.created_at > a.since
       ) ELSE (
         SELECT u.display_name FROM versions v JOIN users u ON u.id = v.author
         WHERE v.ref = a.ref AND v.number = a.number
       ) END, '')::text AS who,
       (SELECT count(*) FROM approvals p JOIN users u ON u.id = p.user_id
        WHERE u.active AND p.ref = a.ref AND p.number = a.number)::int AS approvals
FROM attention a
LEFT JOIN threads t ON t.id = a.thread
WHERE a.user_id = $1
ORDER BY a.kind, a.at DESC, a.ref;

-- Opening a verse's page marks its threads read for the member.
-- name: MarkThreadsRead :many
INSERT INTO thread_reads (user_id, thread)
SELECT sqlc.arg(user_id), t.id FROM threads t WHERE t.ref = sqlc.arg(ref)
ON CONFLICT (user_id, thread) DO UPDATE SET read_at = now()
RETURNING thread;
