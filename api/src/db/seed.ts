import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { hashPassword } from '../auth/passwords.js';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';
import { seedDefaultLookupsForOrg } from '../repositories/lookups.repo.js';
import type { Role, TicketPriority, TicketStatus } from '../types.js';

interface SeedUser {
  email: string;
  name: string;
  role: Role;
  password: string;
}

interface SeedTicket {
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdByEmail: string;
  assigneeEmail: string | null;
  comments: Array<{ authorEmail: string; body: string }>;
  slaDueInSeconds?: number;
  resolutionDueInMinutes?: number;
}

interface SeedOrg {
  name: string;
  users: SeedUser[];
  tickets: SeedTicket[];
}

const DEFAULT_SEED_PASSWORD = 'Password123!';

const SEED_ORGS: SeedOrg[] = [
  {
    name: 'Acme Support',
    users: [
      {
        email: 'admin@acme.test',
        name: 'Alice Admin',
        role: 'admin',
        password: DEFAULT_SEED_PASSWORD,
      },
      {
        email: 'agent@acme.test',
        name: 'Aaron Agent',
        role: 'agent',
        password: DEFAULT_SEED_PASSWORD,
      },
      {
        email: 'viewer@acme.test',
        name: 'Vera Viewer',
        role: 'viewer',
        password: DEFAULT_SEED_PASSWORD,
      },
    ],
    tickets: [
      {
        title: 'Checkout webhook retries failing',
        description: 'Customers report delayed order confirmations after payment.',
        status: 'open',
        priority: 'urgent',
        createdByEmail: 'admin@acme.test',
        assigneeEmail: 'agent@acme.test',
        comments: [],
        slaDueInSeconds: 120,
        resolutionDueInMinutes: 30,
      },
      {
        title: 'Password reset link expires too early',
        description: 'Reset links expire after 2 minutes instead of 15 minutes.',
        status: 'in_progress',
        priority: 'high',
        createdByEmail: 'agent@acme.test',
        assigneeEmail: 'agent@acme.test',
        comments: [
          {
            authorEmail: 'agent@acme.test',
            body: 'Checking token TTL configuration in the auth service.',
          },
        ],
        resolutionDueInMinutes: 60,
      },
      {
        title: 'Export CSV button misaligned on mobile',
        description: 'Small layout issue on viewports below 420px.',
        status: 'open',
        priority: 'low',
        createdByEmail: 'admin@acme.test',
        assigneeEmail: null,
        comments: [],
        slaDueInSeconds: 3600,
        resolutionDueInMinutes: 480,
      },
      {
        title: 'Audit log download for Q3',
        description: 'Provide the quarterly export requested by compliance.',
        status: 'resolved',
        priority: 'medium',
        createdByEmail: 'admin@acme.test',
        assigneeEmail: 'admin@acme.test',
        comments: [
          {
            authorEmail: 'admin@acme.test',
            body: 'Export generated and shared with compliance.',
          },
        ],
      },
    ],
  },
  {
    name: 'Globex Desk',
    users: [
      {
        email: 'admin@globex.test',
        name: 'Grace Admin',
        role: 'admin',
        password: DEFAULT_SEED_PASSWORD,
      },
      {
        email: 'agent@globex.test',
        name: 'Gavin Agent',
        role: 'agent',
        password: DEFAULT_SEED_PASSWORD,
      },
      {
        email: 'viewer@globex.test',
        name: 'Gina Viewer',
        role: 'viewer',
        password: DEFAULT_SEED_PASSWORD,
      },
    ],
    tickets: [
      {
        title: 'SSO login loop for EU region',
        description: 'European users are redirected back to the login screen after SAML callback.',
        status: 'open',
        priority: 'high',
        createdByEmail: 'admin@globex.test',
        assigneeEmail: null,
        comments: [],
        slaDueInSeconds: 300,
        resolutionDueInMinutes: 60,
      },
      {
        title: 'Invoice PDF logo cropped',
        description: 'Company logo appears clipped at the top right margin.',
        status: 'in_progress',
        priority: 'medium',
        createdByEmail: 'agent@globex.test',
        assigneeEmail: 'agent@globex.test',
        comments: [
          {
            authorEmail: 'agent@globex.test',
            body: 'Reproduced locally; adjusting SVG viewBox.',
          },
        ],
        resolutionDueInMinutes: 240,
      },
      {
        title: 'Decommission legacy API key',
        description: 'Rotate and close out the deprecated v1 integration key.',
        status: 'closed',
        priority: 'low',
        createdByEmail: 'admin@globex.test',
        assigneeEmail: 'admin@globex.test',
        comments: [
          {
            authorEmail: 'admin@globex.test',
            body: 'Legacy key revoked and confirmed unused for 7 days.',
          },
        ],
      },
    ],
  },
];

async function ensureOrganization(client: pg.PoolClient, name: string): Promise<string> {
  const existing = await client.query<{ id: string }>(
    'SELECT id FROM organizations WHERE name = $1 ORDER BY created_at ASC LIMIT 1',
    [name],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const inserted = await client.query<{ id: string }>(
    'INSERT INTO organizations (name) VALUES ($1) RETURNING id',
    [name],
  );
  const id = inserted.rows[0]?.id;
  if (!id) {
    throw new Error(`Failed to seed organization ${name}`);
  }
  return id;
}

async function ensureUser(client: pg.PoolClient, orgId: string, user: SeedUser): Promise<string> {
  const existing = await client.query<{ id: string }>(
    'SELECT id FROM users WHERE lower(email) = lower($1)',
    [user.email],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const passwordHash = await hashPassword(user.password);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO users (org_id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [orgId, user.email.toLowerCase(), user.name, passwordHash, user.role],
  );
  const id = inserted.rows[0]?.id;
  if (!id) {
    throw new Error(`Failed to seed user ${user.email}`);
  }
  return id;
}

async function seedOrg(client: pg.PoolClient, orgSeed: SeedOrg): Promise<boolean> {
  const orgId = await ensureOrganization(client, orgSeed.name);
  await seedDefaultLookupsForOrg(orgId, client);
  const userIds = new Map<string, string>();

  for (const user of orgSeed.users) {
    const id = await ensureUser(client, orgId, user);
    userIds.set(user.email, id);
  }

  const existingTickets = await client.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM tickets WHERE org_id = $1',
    [orgId],
  );
  if (Number(existingTickets.rows[0]?.count ?? '0') > 0) {
    return false;
  }

  for (const ticket of orgSeed.tickets) {
    const createdBy = userIds.get(ticket.createdByEmail);
    const assigneeId = ticket.assigneeEmail ? (userIds.get(ticket.assigneeEmail) ?? null) : null;
    if (!createdBy) {
      throw new Error(`Missing seed creator ${ticket.createdByEmail}`);
    }

    const nowMs = Date.now();
    const slaDueAt =
      ticket.slaDueInSeconds !== undefined ? new Date(nowMs + ticket.slaDueInSeconds * 1000) : null;
    const resolutionDueAt =
      ticket.resolutionDueInMinutes !== undefined
        ? new Date(nowMs + ticket.resolutionDueInMinutes * 60 * 1000)
        : null;

    const insertedTicket = await client.query<{ id: string }>(
      `INSERT INTO tickets (
         org_id, title, description, status, priority, assignee_id, created_by,
         sla_due_at, resolution_due_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        orgId,
        ticket.title,
        ticket.description,
        ticket.status,
        ticket.priority,
        assigneeId,
        createdBy,
        slaDueAt,
        resolutionDueAt,
      ],
    );
    const ticketId = insertedTicket.rows[0]?.id;
    if (!ticketId) {
      throw new Error(`Failed to seed ticket ${ticket.title}`);
    }

    await client.query(
      `INSERT INTO ticket_history (org_id, ticket_id, actor_id, action, details)
       VALUES ($1, $2, $3, 'created', $4::jsonb)`,
      [
        orgId,
        ticketId,
        createdBy,
        JSON.stringify({ priority: ticket.priority, status: ticket.status }),
      ],
    );

    for (const comment of ticket.comments) {
      const authorId = userIds.get(comment.authorEmail);
      if (!authorId) {
        throw new Error(`Missing seed comment author ${comment.authorEmail}`);
      }
      const insertedComment = await client.query<{ id: string }>(
        `INSERT INTO comments (org_id, ticket_id, author_id, body)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [orgId, ticketId, authorId, comment.body],
      );
      const commentId = insertedComment.rows[0]?.id;
      if (commentId) {
        await client.query(
          `INSERT INTO ticket_history (org_id, ticket_id, actor_id, action, details)
           VALUES ($1, $2, $3, 'comment_added', $4::jsonb)`,
          [orgId, ticketId, authorId, JSON.stringify({ commentId })],
        );
      }
    }
  }

  return true;
}

export async function runSeed(
  pool: pg.Pool,
  log: (msg: string, meta?: Record<string, unknown>) => void,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const org of SEED_ORGS) {
      const seededTickets = await seedOrg(client, org);
      log('seeded organization', { org: org.name, seededTickets });
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
  try {
    await runSeed(pool, (msg, meta) => {
      logger.info(meta ?? {}, msg);
    });
    logger.info('seed complete');
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err: unknown) => {
    console.error(JSON.stringify({ level: 'fatal', msg: 'seed failed', err: String(err) }));
    process.exit(1);
  });
}
