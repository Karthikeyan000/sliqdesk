import type { Role, UserLoginRow, UserRow } from '../types.js';
import type { Queryable } from './orgs.repo.js';

interface RawUserRow {
  id: string;
  org_id: string;
  email: string;
  name: string;
  role: Role;
  deactivated_at: Date | null;
  created_at: Date;
}

interface RawUserLoginRow extends RawUserRow {
  password_hash: string;
}

function mapUser(row: RawUserRow): UserRow {
  return {
    id: row.id,
    orgId: row.org_id,
    email: row.email,
    name: row.name,
    role: row.role,
    deactivatedAt: row.deactivated_at,
    createdAt: row.created_at,
  };
}

export interface CreateUserInput {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
}

export async function createUser(
  orgId: string,
  input: CreateUserInput,
  db: Queryable,
): Promise<UserRow> {
  const result = await db.query<RawUserRow>(
    `INSERT INTO users (org_id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, org_id, email, name, role, deactivated_at, created_at`,
    [orgId, input.email.trim().toLowerCase(), input.name.trim(), input.passwordHash, input.role],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create user');
  }
  return mapUser(row);
}

// Login looks up by email before a session (and therefore orgId) exists.
// Email is globally unique case-insensitively.
export async function findUserByEmailForLogin(
  email: string,
  db: Queryable,
): Promise<UserLoginRow | null> {
  const result = await db.query<RawUserLoginRow>(
    `SELECT id, org_id, email, name, password_hash, role, deactivated_at, created_at
     FROM users
     WHERE lower(email) = lower($1)`,
    [email.trim()],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    ...mapUser(row),
    passwordHash: row.password_hash,
  };
}

export async function findActiveUserById(
  orgId: string,
  userId: string,
  db: Queryable,
): Promise<UserRow | null> {
  const result = await db.query<RawUserRow>(
    `SELECT id, org_id, email, name, role, deactivated_at, created_at
     FROM users
     WHERE org_id = $1 AND id = $2 AND deactivated_at IS NULL`,
    [orgId, userId],
  );
  const row = result.rows[0];
  return row ? mapUser(row) : null;
}
