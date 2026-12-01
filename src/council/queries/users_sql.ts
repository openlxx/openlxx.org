import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const createUserQuery = `-- name: CreateUser :one
INSERT INTO users (display_name, password_hash, role, cc0_agreed_at)
VALUES ($1, $2, $3, now())
RETURNING id, display_name, password_hash, role, active, cc0_agreed_at, last_seen_at, created_at, terms_agreed_at, terms_version`;

export interface CreateUserArgs {
    displayName: string;
    passwordHash: string;
    role: string;
}

export interface CreateUserRow {
    id: number;
    displayName: string;
    passwordHash: string;
    role: string;
    active: boolean;
    cc0AgreedAt: Date;
    lastSeenAt: Date | null;
    createdAt: Date;
    termsAgreedAt: Date | null;
    termsVersion: string | null;
}

export async function createUser(client: Client, args: CreateUserArgs): Promise<CreateUserRow | null> {
    const result = await client.query({
        text: createUserQuery,
        values: [args.displayName, args.passwordHash, args.role],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        passwordHash: row[2],
        role: row[3],
        active: row[4],
        cc0AgreedAt: row[5],
        lastSeenAt: row[6],
        createdAt: row[7],
        termsAgreedAt: row[8],
        termsVersion: row[9]
    };
}

export const getUserByDisplayNameQuery = `-- name: GetUserByDisplayName :one
SELECT id, display_name, password_hash, role, active, cc0_agreed_at, last_seen_at, created_at, terms_agreed_at, terms_version FROM users
WHERE lower(display_name) = lower($1)`;

export interface GetUserByDisplayNameArgs {
    displayName: string;
}

export interface GetUserByDisplayNameRow {
    id: number;
    displayName: string;
    passwordHash: string;
    role: string;
    active: boolean;
    cc0AgreedAt: Date;
    lastSeenAt: Date | null;
    createdAt: Date;
    termsAgreedAt: Date | null;
    termsVersion: string | null;
}

export async function getUserByDisplayName(client: Client, args: GetUserByDisplayNameArgs): Promise<GetUserByDisplayNameRow | null> {
    const result = await client.query({
        text: getUserByDisplayNameQuery,
        values: [args.displayName],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        passwordHash: row[2],
        role: row[3],
        active: row[4],
        cc0AgreedAt: row[5],
        lastSeenAt: row[6],
        createdAt: row[7],
        termsAgreedAt: row[8],
        termsVersion: row[9]
    };
}

