-- The review pages (#117).

-- name: CountActiveMembers :one
SELECT count(*)::integer AS members FROM users WHERE active;

-- The council's progress (#122), per chapter: the ref up to its last dot,
-- 'gen.1' for 'gen.1.1'. A verse is accepted when its newest version is its
-- accepted one (by the council or an admin), and in review when it has a
-- version that is not; as the verse pages' status and CountWaiting have it.
-- Chapters with no version and no open thread have no row.
-- name: CountProgress :many
WITH newest AS (
  SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC
), accepted AS (
  SELECT DISTINCT ON (ref) ref, number FROM acceptances ORDER BY ref, id DESC
), verses AS (
  SELECT n.ref, a.number IS NOT DISTINCT FROM n.number AS accepted
  FROM newest n
  LEFT JOIN accepted a ON a.ref = n.ref
), open AS (
  SELECT ref, count(*) AS threads FROM threads WHERE resolved_at IS NULL GROUP BY ref
)
SELECT regexp_replace(coalesce(v.ref, o.ref), '\.[^.]*$', '')::text AS chapter,
       count(*) FILTER (WHERE v.accepted)::int AS accepted,
       count(*) FILTER (WHERE NOT v.accepted)::int AS in_review,
       coalesce(sum(o.threads), 0)::int AS threads
FROM verses v
FULL JOIN open o ON o.ref = v.ref
GROUP BY 1;
