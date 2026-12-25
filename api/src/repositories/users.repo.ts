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
  org_name: string;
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
    `SELECT u.id, u.org_id, o.name AS org_name, u.email, u.name, u.password_hash, u.role, u.deactivated_at, u.created_at
     FROM users u
     INNER JOIN organizations o ON o.id = u.org_id
     WHERE lower(u.email) = lower($1)`,
    [email.trim()],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    ...mapUser(row),
    passwordHash: row.password_hash,
    orgName: row.org_name,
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

export async function listMembers(orgId: string, db: Queryable): Promise<UserRow[]> {
  const result = await db.query<RawUserRow>(
    `SELECT id, org_id, email, name, role, deactivated_at, created_at
     FROM users
     WHERE org_id = $1 AND deactivated_at IS NULL
     ORDER BY created_at ASC, id ASC`,
    [orgId],
  );
  return result.rows.map(mapUser);
}

// Locks active admin rows for an org inside a transaction so concurrent
// demote/remove requests cannot leave the organization without an Admin.
export async function lockActiveAdmins(orgId: string, db: Queryable): Promise<string[]> {
  const result = await db.query<{ id: string }>(
    `SELECT id
     FROM users
     WHERE org_id = $1 AND role = 'admin' AND deactivated_at IS NULL
     FOR UPDATE`,
    [orgId],
  );
  return result.rows.map((row) => row.id);
}

export async function updateMemberRole(
  orgId: string,
  userId: string,
  role: Role,
  db: Queryable,
): Promise<UserRow | null> {
  const result = await db.query<RawUserRow>(
    `UPDATE users
     SET role = $3
     WHERE org_id = $1 AND id = $2 AND deactivated_at IS NULL
     RETURNING id, org_id, email, name, role, deactivated_at, created_at`,
    [orgId, userId, role],
  );
  const row = result.rows[0];
  return row ? mapUser(row) : null;
}

export async function deactivateMember(
  orgId: string,
  userId: string,
  db: Queryable,
): Promise<boolean> {
  const result = await db.query(
    `UPDATE users
     SET deactivated_at = now()
     WHERE org_id = $1 AND id = $2 AND deactivated_at IS NULL`,
    [orgId, userId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function unassignMemberOpenTickets(
  orgId: string,
  userId: string,
  db: Queryable,
): Promise<void> {
  await db.query(
    `UPDATE tickets
     SET assignee_id = NULL, updated_at = now()
     WHERE org_id = $1 AND assignee_id = $2 AND status <> 'closed'`,
    [orgId, userId],
  );
}
