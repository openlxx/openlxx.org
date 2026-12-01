import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const createInviteQuery = `-- name: CreateInvite :one

INSERT INTO invites (token_hash, role, note, invited_by, expires_at)
VALUES ($1, $2, $3, $4, now() + interval '7 days')
RETURNING id, token_hash, role, note, invited_by, expires_at, used_at, created_at`;

export interface CreateInviteArgs {
    tokenHash: string;
    role: string;
    note: string;
    invitedBy: number | null;
}

export interface CreateInviteRow {
    id: number;
    tokenHash: string;
    role: string;
    note: string;
    invitedBy: number | null;
    expiresAt: Date;
    usedAt: Date | null;
    createdAt: Date;
}

export async function createInvite(client: Client, args: CreateInviteArgs): Promise<CreateInviteRow | null> {
    const result = await client.query({
        text: createInviteQuery,
        values: [args.tokenHash, args.role, args.note, args.invitedBy],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        tokenHash: row[1],
        role: row[2],
        note: row[3],
        invitedBy: row[4],
        expiresAt: row[5],
        usedAt: row[6],
        createdAt: row[7]
    };
}

export const getInviteQuery = `-- name: GetInvite :one
SELECT i.role, u.display_name AS invited_by_name
FROM invites i
LEFT JOIN users u ON u.id = i.invited_by
WHERE i.token_hash = $1 AND i.used_at IS NULL AND i.expires_at > now()`;

export interface GetInviteArgs {
    tokenHash: string;
}

export interface GetInviteRow {
    role: string;
    invitedByName: string | null;
}

export async function getInvite(client: Client, args: GetInviteArgs): Promise<GetInviteRow | null> {
    const result = await client.query({
        text: getInviteQuery,
        values: [args.tokenHash],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        role: row[0],
        invitedByName: row[1]
    };
}

export const joinWithInviteQuery = `-- name: JoinWithInvite :one
WITH invite AS (
  UPDATE invites SET used_at = now()
  WHERE token_hash = $4 AND used_at IS NULL AND expires_at > now()
  RETURNING role
)
INSERT INTO users (display_name, password_hash, role, cc0_agreed_at, terms_agreed_at, terms_version)
SELECT $1, $2, invite.role, now(), now(),
  $3::text
FROM invite
RETURNING id, display_name, role`;

export interface JoinWithInviteArgs {
    displayName: string;
    passwordHash: string;
    termsVersion: string;
    tokenHash: string;
}

export interface JoinWithInviteRow {
    id: number;
    displayName: string;
    role: string;
}

export async function joinWithInvite(client: Client, args: JoinWithInviteArgs): Promise<JoinWithInviteRow | null> {
    const result = await client.query({
        text: joinWithInviteQuery,
        values: [args.displayName, args.passwordHash, args.termsVersion, args.tokenHash],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        role: row[2]
    };
}

export const createPasswordResetQuery = `-- name: CreatePasswordReset :one
INSERT INTO password_resets (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + interval '3 days')
RETURNING id, token_hash, user_id, expires_at, used_at, created_at`;

export interface CreatePasswordResetArgs {
    tokenHash: string;
    userId: number;
}

export interface CreatePasswordResetRow {
    id: number;
    tokenHash: string;
    userId: number;
    expiresAt: Date;
    usedAt: Date | null;
    createdAt: Date;
}

export async function createPasswordReset(client: Client, args: CreatePasswordResetArgs): Promise<CreatePasswordResetRow | null> {
    const result = await client.query({
        text: createPasswordResetQuery,
        values: [args.tokenHash, args.userId],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        tokenHash: row[1],
        userId: row[2],
        expiresAt: row[3],
        usedAt: row[4],
        createdAt: row[5]
    };
}

export const getPasswordResetQuery = `-- name: GetPasswordReset :one
SELECT u.display_name
FROM password_resets r
JOIN users u ON u.id = r.user_id
WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.active`;

export interface GetPasswordResetArgs {
    tokenHash: string;
}

export interface GetPasswordResetRow {
    displayName: string;
}

export async function getPasswordReset(client: Client, args: GetPasswordResetArgs): Promise<GetPasswordResetRow | null> {
    const result = await client.query({
        text: getPasswordResetQuery,
        values: [args.tokenHash],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        displayName: row[0]
    };
}

export const resetPasswordQuery = `-- name: ResetPassword :one
WITH reset AS (
  UPDATE password_resets r SET used_at = now()
  FROM users u
  WHERE r.token_hash = $2 AND r.used_at IS NULL AND r.expires_at > now()
    AND u.id = r.user_id AND u.active
  RETURNING r.user_id
), ended AS (
  DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM reset)
)
UPDATE users SET password_hash = $1
FROM reset
WHERE users.id = reset.user_id
RETURNING users.id, users.display_name, users.role`;

export interface ResetPasswordArgs {
    passwordHash: string;
    tokenHash: string;
}

export interface ResetPasswordRow {
    id: number;
    displayName: string;
    role: string;
}

export async function resetPassword(client: Client, args: ResetPasswordArgs): Promise<ResetPasswordRow | null> {
    const result = await client.query({
        text: resetPasswordQuery,
        values: [args.passwordHash, args.tokenHash],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        role: row[2]
    };
}

export const createSessionQuery = `-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + interval '30 days')`;

export interface CreateSessionArgs {
    tokenHash: string;
    userId: number;
}

export async function createSession(client: Client, args: CreateSessionArgs): Promise<void> {
    await client.query({
        text: createSessionQuery,
        values: [args.tokenHash, args.userId],
        rowMode: "array"
    });
}

export const getSessionUserQuery = `-- name: GetSessionUser :one
UPDATE users u SET last_seen_at = now()
FROM sessions s
WHERE s.token_hash = $1 AND s.user_id = u.id AND s.expires_at > now() AND u.active
RETURNING u.id, u.display_name, u.role`;

export interface GetSessionUserArgs {
    tokenHash: string;
}

export interface GetSessionUserRow {
    id: number;
    displayName: string;
    role: string;
}

export async function getSessionUser(client: Client, args: GetSessionUserArgs): Promise<GetSessionUserRow | null> {
    const result = await client.query({
        text: getSessionUserQuery,
        values: [args.tokenHash],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        role: row[2]
    };
}

export const deleteSessionQuery = `-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = $1`;

export interface DeleteSessionArgs {
    tokenHash: string;
}

export async function deleteSession(client: Client, args: DeleteSessionArgs): Promise<void> {
    await client.query({
        text: deleteSessionQuery,
        values: [args.tokenHash],
        rowMode: "array"
    });
}

