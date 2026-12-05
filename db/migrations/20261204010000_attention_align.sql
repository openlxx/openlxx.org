-- migrate:up
-- Needs attention (#121) learns about alignments (#200): a version can be
-- approved only once its alignment is complete (versions.aligned), so a verse
-- whose newest version is not aligned waits on an alignment, not on
-- approvals. KIND gains:
--   align  the verse's newest version (NUMBER) is not aligned: it is open, or
--          it is the accepted one, accepted before alignments existed (#198:
--          they keep their text, and the council completes the draft).
-- An approval on a version that is not aligned (made before this) no longer
-- counts towards acceptance (db/queries/approvals.sql).
CREATE OR REPLACE VIEW attention AS
WITH newest AS (
  SELECT DISTINCT ON (ref) ref, number, created_at, aligned FROM versions ORDER BY ref, number DESC
), open AS (
  SELECT n.ref, n.number, n.created_at, n.aligned
  FROM newest n
  LEFT JOIN LATERAL (
    SELECT c.number FROM acceptances c WHERE c.ref = n.ref ORDER BY c.id DESC LIMIT 1
  ) a ON true
  WHERE a.number IS DISTINCT FROM n.number OR NOT n.aligned
)
SELECT u.id AS user_id, 'thread'::text AS kind, t.ref, t.id AS thread,
       NULL::integer AS number, NULL::integer AS approved,
       c.theirs AS at, greatest(c.mine, r.read_at) AS since
FROM users u
JOIN LATERAL (SELECT DISTINCT m.thread FROM comments m WHERE m.author = u.id) p ON true
JOIN threads t ON t.id = p.thread
JOIN LATERAL (
  SELECT max(m.created_at) FILTER (WHERE m.author = u.id) AS mine,
         max(m.created_at) FILTER (WHERE m.author <> u.id) AS theirs
  FROM comments m WHERE m.thread = t.id
) c ON true
LEFT JOIN thread_reads r ON r.thread = t.id AND r.user_id = u.id
WHERE u.active AND c.theirs > greatest(c.mine, r.read_at)
UNION ALL
SELECT u.id,
       CASE WHEN NOT o.aligned THEN 'align' WHEN p.number IS NULL THEN 'waiting' ELSE 'superseded' END,
       o.ref, NULL, o.number, p.number, o.created_at, NULL
FROM users u
CROSS JOIN open o
LEFT JOIN approvals p ON p.user_id = u.id AND p.ref = o.ref
WHERE u.active AND (NOT o.aligned OR p.number IS DISTINCT FROM o.number);

-- migrate:down
CREATE OR REPLACE VIEW attention AS
WITH open AS (
  SELECT n.ref, n.number, n.created_at
  FROM (SELECT DISTINCT ON (ref) ref, number, created_at FROM versions ORDER BY ref, number DESC) n
  LEFT JOIN LATERAL (
    SELECT c.number FROM acceptances c WHERE c.ref = n.ref ORDER BY c.id DESC LIMIT 1
  ) a ON true
  WHERE a.number IS DISTINCT FROM n.number
)
SELECT u.id AS user_id, 'thread'::text AS kind, t.ref, t.id AS thread,
       NULL::integer AS number, NULL::integer AS approved,
       c.theirs AS at, greatest(c.mine, r.read_at) AS since
FROM users u
JOIN LATERAL (SELECT DISTINCT m.thread FROM comments m WHERE m.author = u.id) p ON true
JOIN threads t ON t.id = p.thread
JOIN LATERAL (
  SELECT max(m.created_at) FILTER (WHERE m.author = u.id) AS mine,
         max(m.created_at) FILTER (WHERE m.author <> u.id) AS theirs
  FROM comments m WHERE m.thread = t.id
) c ON true
LEFT JOIN thread_reads r ON r.thread = t.id AND r.user_id = u.id
WHERE u.active AND c.theirs > greatest(c.mine, r.read_at)
UNION ALL
SELECT u.id, CASE WHEN p.number IS NULL THEN 'waiting' ELSE 'superseded' END, o.ref, NULL,
       o.number, p.number, o.created_at, NULL
FROM users u
CROSS JOIN open o
LEFT JOIN approvals p ON p.user_id = u.id AND p.ref = o.ref
WHERE u.active AND p.number IS DISTINCT FROM o.number;
