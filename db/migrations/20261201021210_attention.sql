-- migrate:up
-- Needs attention (#121): when each member last read each thread. Opening a
-- verse's page marks its threads read (src/lib/site.ts).
CREATE TABLE thread_reads (
  user_id integer NOT NULL REFERENCES users (id),
  thread integer NOT NULL REFERENCES threads (id),
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, thread)
);

-- The threads a member has taken part in.
CREATE INDEX comments_author ON comments (author, thread);

-- What needs each active member, computed from the tables above; there is no
-- notification store. KIND is one of:
--   thread      a thread they commented on (or started) has comments by others
--               since their own last comment or their last read (SINCE); AT is
--               the newest of those.
--   superseded  their approval (APPROVED) is on an earlier version than the
--               verse's newest (NUMBER), which is not accepted.
--   waiting     they have no approval on the verse, whose newest version
--               (NUMBER) is not accepted.
-- The last two together are CountWaiting (db/queries/approvals.sql).
CREATE VIEW attention AS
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

-- migrate:down
DROP VIEW attention;
DROP INDEX comments_author;
DROP TABLE thread_reads;
