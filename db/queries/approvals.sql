-- Approvals and acceptance (#119). Changes go through src/council/approvals.ts,
-- which takes LockApprovals first, in the same transaction.

-- Every change that can complete or force an acceptance (an approval, a
-- forced acceptance, a member deactivated) takes this lock, so each one sees
-- the others committed: an approval and a deactivation racing cannot both
-- miss that together they make the council unanimous.
-- name: LockApprovals :exec
SELECT pg_advisory_xact_lock(hashtext('council approvals'));

-- Approves a version, moving the member's approval from any other version of
-- the verse. No row when there is no such version, or its alignment is not
-- complete (#200).
-- name: Approve :one
INSERT INTO approvals (ref, number, user_id)
SELECT v.ref, v.number, sqlc.arg(user_id) FROM versions v
WHERE v.ref = sqlc.arg(ref) AND v.number = sqlc.arg(number) AND v.aligned
ON CONFLICT (ref, user_id) DO UPDATE SET number = excluded.number, created_at = now()
RETURNING number;

-- name: Withdraw :exec
DELETE FROM approvals WHERE ref = $1 AND user_id = $2;

-- Records an acceptance for each version every active member approves (of
-- one verse, or of all with a null ref), unless the verse's newest acceptance
-- is already that version by the whole council. A version an admin forced
-- that then gets every approval is recorded again, as unanimous. Only an
-- aligned version (#200) can be accepted: an approval made on one that is
-- not, before alignments, does not count.
-- name: RecordUnanimous :many
WITH members AS (
  SELECT count(*) AS n FROM users WHERE active
), tally AS (
  SELECT a.ref, a.number, count(*) AS approvals
  FROM approvals a
  JOIN users u ON u.id = a.user_id
  JOIN versions v ON v.ref = a.ref AND v.number = a.number AND v.aligned
  WHERE u.active AND (sqlc.narg(ref)::text IS NULL OR a.ref = sqlc.narg(ref)::text)
  GROUP BY a.ref, a.number
)
INSERT INTO acceptances (ref, number)
SELECT t.ref, t.number
FROM tally t, members m
WHERE t.approvals = m.n
  AND NOT EXISTS (
    SELECT 1
    FROM (SELECT c.number, c.forced_by FROM acceptances c WHERE c.ref = t.ref ORDER BY c.id DESC LIMIT 1) newest
    WHERE newest.number = t.number AND newest.forced_by IS NULL
  )
RETURNING ref, number;

-- An admin accepts a version without full approval. No row when there is no
-- such version, it is already the accepted one, or its alignment is not
-- complete (#200).
-- name: ForceAcceptance :one
INSERT INTO acceptances (ref, number, forced_by, reason)
SELECT v.ref, v.number, sqlc.arg(forced_by), sqlc.arg(reason)
FROM versions v
WHERE v.ref = sqlc.arg(ref) AND v.number = sqlc.arg(number) AND v.aligned
  AND (SELECT c.number FROM acceptances c WHERE c.ref = v.ref ORDER BY c.id DESC LIMIT 1)
    IS DISTINCT FROM v.number
RETURNING number;

-- The active members' approvals on the given verses. A deactivated member's
-- approvals stay in the table and count again if they are reactivated.
-- name: ListApprovals :many
SELECT a.ref, a.number, u.display_name AS member
FROM approvals a
JOIN users u ON u.id = a.user_id
WHERE u.active AND a.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY a.ref, lower(u.display_name);

-- Each verse's accepted version: its newest acceptance.
-- name: ListAccepted :many
SELECT DISTINCT ON (a.ref) a.ref, a.number, u.display_name AS forced_by, a.reason, a.created_at
FROM acceptances a
LEFT JOIN users u ON u.id = a.forced_by
WHERE a.ref = ANY(sqlc.arg(refs)::text[])
ORDER BY a.ref, a.id DESC;

-- name: ListActiveMembers :many
SELECT display_name FROM users WHERE active ORDER BY lower(display_name);

-- How many verses wait on each active member: the verse's newest version is
-- not its accepted one, and the member's approval is not on it.
-- name: CountWaiting :many
WITH newest AS (
  SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC
), accepted AS (
  SELECT DISTINCT ON (ref) ref, number FROM acceptances ORDER BY ref, id DESC
), open AS (
  SELECT n.ref, n.number
  FROM newest n
  LEFT JOIN accepted a ON a.ref = n.ref
  WHERE a.number IS DISTINCT FROM n.number
)
SELECT u.id, (
  SELECT count(*) FROM open o
  WHERE NOT EXISTS (
    SELECT 1 FROM approvals p WHERE p.user_id = u.id AND p.ref = o.ref AND p.number = o.number
  )
)::int AS waiting
FROM users u
WHERE u.active;
