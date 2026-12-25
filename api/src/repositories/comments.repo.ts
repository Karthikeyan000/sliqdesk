import type { CommentRow, Role } from '../types.js';
import type { Queryable } from './orgs.repo.js';

interface RawCommentRow {
  id: string;
  org_id: string;
  ticket_id: string;
  author_id: string;
  author_name: string;
  author_role: Role;
  body: string;
  created_at: Date;
}

function mapComment(row: RawCommentRow): CommentRow {
  return {
    id: row.id,
    orgId: row.org_id,
    ticketId: row.ticket_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function listComments(
  orgId: string,
  ticketId: string,
  db: Queryable,
): Promise<CommentRow[]> {
  const result = await db.query<RawCommentRow>(
    `SELECT c.id, c.org_id, c.ticket_id, c.author_id,
            u.name AS author_name, u.role AS author_role,
            c.body, c.created_at
     FROM comments c
     INNER JOIN users u ON u.org_id = c.org_id AND u.id = c.author_id
     WHERE c.org_id = $1 AND c.ticket_id = $2
     ORDER BY c.created_at ASC, c.id ASC`,
    [orgId, ticketId],
  );
  return result.rows.map(mapComment);
}

export async function createComment(
  orgId: string,
  ticketId: string,
  authorId: string,
  body: string,
  db: Queryable,
): Promise<CommentRow> {
  const result = await db.query<RawCommentRow>(
    `WITH inserted AS (
       INSERT INTO comments (org_id, ticket_id, author_id, body)
       VALUES ($1, $2, $3, $4)
       RETURNING id, org_id, ticket_id, author_id, body, created_at
     )
     SELECT i.id, i.org_id, i.ticket_id, i.author_id,
            u.name AS author_name, u.role AS author_role,
            i.body, i.created_at
     FROM inserted i
     INNER JOIN users u ON u.org_id = i.org_id AND u.id = i.author_id`,
    [orgId, ticketId, authorId, body.trim()],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create comment');
  }
  return mapComment(row);
}
