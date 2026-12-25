import type { Role, SessionWithUserRow } from '../types.js';
import type { Queryable } from './orgs.repo.js';

interface RawSessionWithUserRow {
  token_hash: string;
  expires_at: Date;
  user_id: string;
  org_id: string;
  org_name: string;
  email: string;
  name: string;
  role: Role;
  deactivated_at: Date | null;
}

export async function createSession(
  tokenHash: string,
  userId: string,
  expiresAt: Date,
  db: Queryable,
): Promise<void> {
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  );
}

// Resolves a session token hash to the user's current role and active status.
// Joining users on every request ensures role changes and removals apply immediately.
export async function findSessionWithUser(
  tokenHash: string,
  db: Queryable,
): Promise<SessionWithUserRow | null> {
  const result = await db.query<RawSessionWithUserRow>(
    `SELECT s.token_hash, s.expires_at,
            u.id AS user_id, u.org_id, o.name AS org_name, u.email, u.name, u.role, u.deactivated_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     INNER JOIN organizations o ON o.id = u.org_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    userId: row.user_id,
    orgId: row.org_id,
    orgName: row.org_name,
    email: row.email,
    name: row.name,
    role: row.role,
    deactivatedAt: row.deactivated_at,
  };
}

export async function deleteSessionByTokenHash(tokenHash: string, db: Queryable): Promise<void> {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

export async function deleteSessionsByUserId(
  orgId: string,
  userId: string,
  db: Queryable,
): Promise<void> {
  await db.query(
    `DELETE FROM sessions s
     USING users u
     WHERE s.user_id = u.id AND u.org_id = $1 AND u.id = $2`,
    [orgId, userId],
  );
}
