-- The admin page (#116): members, pending invites, and changes to a member.

-- name: ListMembers :many
SELECT id, display_name, role, active, last_seen_at
FROM users
ORDER BY active DESC, lower(display_name);

-- name: ListPendingInvites :many
SELECT i.id, i.role, i.note, i.expires_at, u.display_name AS invited_by_name
FROM invites i
LEFT JOIN users u ON u.id = i.invited_by
WHERE i.used_at IS NULL AND i.expires_at > now()
ORDER BY i.created_at DESC;

-- name: RevokeInvite :exec
DELETE FROM invites WHERE id = $1 AND used_at IS NULL;

-- Changes a member's role or active flag (null keeps it), unless that would
-- leave no active admin. The active admins are locked first, so two admins
-- demoting each other at once cannot both succeed. Deactivating ends the
-- member's sessions, so reactivating them later does not revive old ones.
-- Returns no row when the member does not exist or the change was refused.
-- name: UpdateMember :one
WITH admins AS (
  SELECT id FROM users WHERE role = 'admin' AND active FOR UPDATE
), updated AS (
  UPDATE users u
  SET role = coalesce(sqlc.narg(role)::text, u.role),
      active = coalesce(sqlc.narg(active)::boolean, u.active)
  WHERE u.id = sqlc.arg(id)
    AND (
      (coalesce(sqlc.narg(role)::text, u.role) = 'admin' AND coalesce(sqlc.narg(active)::boolean, u.active))
      OR u.id NOT IN (SELECT id FROM admins)
      OR (SELECT count(*) FROM admins) > 1
    )
  RETURNING u.id, u.display_name, u.role, u.active
), ended AS (
  DELETE FROM sessions WHERE user_id IN (SELECT id FROM updated WHERE NOT active)
)
SELECT id, display_name, role, active FROM updated;

-- name: GetMember :one
SELECT id, display_name, role, active FROM users WHERE id = $1;
