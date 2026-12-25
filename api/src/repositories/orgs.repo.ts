import type pg from 'pg';
import type { OrganizationRow } from '../types.js';

export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

interface RawOrganizationRow {
  id: string;
  name: string;
  created_at: Date;
}

export async function createOrganization(db: Queryable, name: string): Promise<OrganizationRow> {
  const result = await db.query<RawOrganizationRow>(
    `INSERT INTO organizations (name)
     VALUES ($1)
     RETURNING id, name, created_at`,
    [name.trim()],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create organization');
  }
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
  };
}
