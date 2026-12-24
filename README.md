# SliqDesk

Multi-tenant support desk SaaS built with Node.js, Express, TypeScript, PostgreSQL 18, and React.

## Setup

### Prerequisites
- Docker and Docker Compose (for running the full stack)
- Node.js 22+ and npm (for running lint and tests locally)

### Run with Docker Compose
No `.env` file is required; working defaults are configured in `docker-compose.yml` (see `.env.example` for all supported variables).

```bash
docker compose up --build
```

Services:
- Web UI: `http://localhost:8080`
- API health check: `http://localhost:8080/api/health`

Startup order: `db` (healthy) -> `migrate` (runs SQL migrations and idempotent seed, exits 0) -> `api` and `worker` -> `web` (waits for healthy `api`).

### Seeded logins
Seed runs automatically on startup and is idempotent. All seeded accounts use password `Password123!`.

| Organization | Role | Email | Password |
| --- | --- | --- | --- |
| Acme Support | Admin | `admin@acme.test` | `Password123!` |
| Acme Support | Agent | `agent@acme.test` | `Password123!` |
| Acme Support | Viewer | `viewer@acme.test` | `Password123!` |
| Globex Desk | Admin | `admin@globex.test` | `Password123!` |
| Globex Desk | Agent | `agent@globex.test` | `Password123!` |
| Globex Desk | Viewer | `viewer@globex.test` | `Password123!` |

### Run lint, format check, typecheck, tests, and build
```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

### Trigger an SLA alert
Defaults are `SLA_MINUTES=2` and `SLA_POLL_SECONDS=10` (configurable via env).

1. **Fastest way with seed data:** log in as `admin@acme.test` (or `admin@globex.test`) right after a fresh `docker compose up`. Each org includes an uncommented `high`/`urgent` ticket seeded with `sla_due_at` 60 seconds in the future. Wait ~70 seconds to see the live SLA alert banner and `Overdue` badge.
2. **From scratch:** create a ticket with priority `high` or `urgent` as an Admin or Agent, leave it uncommented, and wait up to `SLA_MINUTES` + `SLA_POLL_SECONDS`.
3. Adding a comment as an Admin or Agent clears both `sla_due_at` and `overdue_at`.

## Architecture

```mermaid
flowchart LR
  Browser["Browser (React + Vite)"] --> Web["web (nginx :8080)"]
  Web -->|"/api/*"| API["api (Express :3000)"]
  Web -->|"/api/events (SSE, no buffering)"| API
  API --> DB[("db (PostgreSQL 18)")]
  API -. "LISTEN sliqdesk_events" .-> DB
  Worker["worker (SLA poller)"] --> DB
  Migrate["migrate (SQL migrations + seed)"] --> DB
```

- **Routes -> Services -> Repositories**: HTTP/validation lives in routes, business rules and transactions in services, and parameterized SQL in repositories.
- **Database**: PostgreSQL 18 with UUID primary keys, `timestamptz`, `CHECK` constraints, and composite foreign keys scoped by `org_id`.
- **Real-time**: Writes emit `pg_notify('sliqdesk_events', payload)` inside the same transaction; the API `LISTEN`s on a dedicated connection and fans out only IDs/event types to clients matching `org_id`.
- **Docker**: `api` and `worker` share the same image; `nginx` serves the React build and proxies `/api` with buffering disabled for `/api/events`.

## Key decisions

| Decision | Choice | Trade-off |
| --- | --- | --- |
| Tenant isolation | `org_id` from session only; required first argument on every tenant-scoped repo function; composite FKs in Postgres | Slightly wider indexes/FKs, in exchange for database-enforced cross-tenant integrity. |
| Cross-org errors | Return `404` instead of `403` for resources in another org | Prevents confirming whether a resource ID exists in another organization. |
| Query layer | Plain `pg` with typed, parameterized SQL | More explicit SQL to write, zero ORM magic to debug or explain. |
| Password hashing | `argon2` (Argon2id) | Strong memory-hard hashing; uses `node:22-bookworm-slim` for reliable prebuilt binaries. |
| Sessions & auth | Server-side sessions in Postgres, 32-byte random token in `HttpOnly`, `SameSite=Lax` cookie, SHA-256 hash stored | One DB lookup per authenticated request, in exchange for immediate revocation and live role/deactivation enforcement. |
| CSRF & rate limiting | `Origin` check + JSON `Content-Type` on state-changing requests; in-memory per-IP limiter on signup/login | Zero extra infra for the core build; Redis-backed distributed limiter deferred as an optional extra. |
| Real-time updates | SSE + PostgreSQL `LISTEN`/`NOTIFY` inside the write transaction | Unidirectional (server to client) fits the requirement and works across multiple API instances without Redis. |
| Background SLA | `sla_due_at` stored on `tickets`; separate `worker` runs one atomic `UPDATE ... RETURNING` | Survives restarts and avoids duplicate alerts across concurrent workers; slight delay up to `SLA_POLL_SECONDS`. |
| Migrations | Numbered SQL files, each applied in a transaction | Simple, inspectable, atomic per file; no automatic down migrations. |
| Frontend | React + Vite + CSS variables (clean slate, navy, and blue palette matching the SD logo) | Zero router or UI framework overhead; focuses on working flows and role-aware controls. |

## API

All errors share one JSON shape: `{ "error": { "code", "message", "details" } }`.

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Checks API and PostgreSQL connectivity |
| `POST` | `/api/auth/signup` | Public (rate limited) | Creates a new organization and its first Admin user, starts a session |
| `POST` | `/api/auth/login` | Public (rate limited) | Verifies credentials and starts a session |
| `POST` | `/api/auth/logout` | Authenticated/any | Deletes the current session, emits `session.revoked`, clears cookie |
| `GET` | `/api/auth/me` | Authenticated | Returns the authenticated user and live role |
| `GET` | `/api/members` | Admin | Lists active members in the organization |
| `POST` | `/api/members` | Admin | Adds a member with a role and temporary password |
| `PATCH` | `/api/members/:id` | Admin | Changes a member's role; guards last active Admin |
| `DELETE` | `/api/members/:id` | Admin | Deactivates member, revokes sessions, unassigns non-closed tickets, closes SSE streams |
| `GET` | `/api/tickets` | All roles | Lists org tickets with `status`, `priority`, `assigneeId` (`unassigned` or UUID) filters and capped pagination (`pageSize` 1-100) |
| `POST` | `/api/tickets` | Admin, Agent | Creates a ticket; starts SLA clock for `high`/`urgent` |
| `GET` | `/api/tickets/:id` | All roles | Views a ticket in the caller's org (`404` for other orgs) |
| `PATCH` | `/api/tickets/:id` | Admin (any), Agent (self/unassigned) | Updates status/priority/assignee with transition and closed-ticket guards |
| `GET` | `/api/tickets/:id/comments` | All roles | Lists comments for a ticket in the caller's org |
| `POST` | `/api/tickets/:id/comments` | Admin, Agent | Adds a comment, clearing SLA deadline and overdue flag |
| `GET` | `/api/events` | Authenticated | SSE stream for org-scoped real-time events (IDs + type only) |

## Implementation status

| Requirement | Status | Notes |
| --- | --- | --- |
| Accounts & orgs (signup, login, logout, member management) | Done | Transactional signup, Argon2id, hashed DB sessions, live role lookup, `FOR UPDATE` last-Admin guard. |
| Roles & server-side permissions | Done | Pure `permissions.ts` matrix enforced server-side with unit tests; cross-org returns `404`. |
| Tickets & comments (transitions, closed rule, filters, pagination) | Done | Pure `tickets.rules.ts`, SQL `status <> 'closed'` race guard, joins (no N+1), capped pagination. |
| Real-time updates (SSE, org-scoped) | Done | Transactional `pg_notify`, dedicated `LISTEN` client with reconnect, stream close on logout/removal. |
| Background SLA worker | Done | Atomic `UPDATE ... RETURNING` in separate `worker` container; emits `ticket.overdue` in same transaction. |
| Frontend (auth, list, detail, comments, members, live updates) | Done | Role-aware controls, collapsible icon sidebar with SD logo, live SSE refetch and SLA alert banner, slate/navy/blue helpdesk theme. |
| Docker Compose one-command startup | Done | Tested from a fresh clone with `docker compose up -d --build --wait` and no `.env` file. |
| Seed data (2 orgs, 3 roles each, sample tickets) | Done | Idempotent `api/src/db/seed.ts` runs automatically after migrations on startup. |
| Unit tests & linting | Done | One command each (`npm test`, `npm run lint`, `npm run format:check`, `npm run typecheck`). |
| Integration/E2E tests against live DB | Not done | Optional extra; core logic covered by unit and `supertest` route tests plus manual Docker smoke checks. |
| Redis caching & distributed rate limiting | Not done | Optional extra deferred to keep the core build simple and avoid stale role/session invalidation bugs. |
| Audit log & CI pipeline | Not done | Optional extras listed in the brief. |

## Assumptions

- **Case-insensitive unique emails globally** (`UNIQUE (lower(email))`), because login accepts email without an org selector.
- **`COOKIE_SECURE=false` by default** so local Docker over `http://localhost:8080` works with no edits; set `COOKIE_SECURE=true` behind HTTPS.
- **Status transitions**: `open` -> `in_progress | resolved | closed`; `in_progress` -> `open | resolved`; `resolved` -> `in_progress | closed`; `closed` -> none.
- **Closed tickets** reject field edits and new comments (enforced in both service and SQL `WHERE status <> 'closed'`).
- **SLA clock** starts on creation or when priority is first raised to `high`/`urgent`. Moving between `high` and `urgent` does not reset it. Lowering priority, resolving, closing, or adding an Admin/Agent comment clears it; an Admin/Agent comment also clears `overdue_at`.
- **Viewers** cannot be assigned tickets.
- **Member removal** soft-deactivates the account (`deactivated_at`), revokes sessions, closes SSE streams, and unassigns non-closed tickets while preserving comments.
- **Reconnection**: SSE events are not replayed; the frontend refetches on reconnect.
- **Assigning other users in UI**: the ticket detail page provides quick "Assign to me" and "Unassign" buttons; assigning to another specific teammate is supported via `PATCH /api/tickets/:id`.

## Next steps (including 100x load)

- Add a dedicated DB-backed integration test script verifying composite FKs, concurrent last-Admin protection, and multi-org SSE isolation end-to-end.
- Add an assignee dropdown in `TicketDetailPage` (for Admins and Agents) and a CI workflow running lint, typecheck, tests, and Docker build.
- **At 100x load:**
  - Add PgBouncer connection pooling and PostgreSQL read replicas for list/detail reads.
  - Switch ticket pagination from `OFFSET` to cursor/keyset pagination on `(created_at, id)`.
  - Move SSE fan-out off Postgres `LISTEN/NOTIFY` to a dedicated pub/sub tier (e.g., Redis Streams or NATS) once notification payload volume grows.
  - Add Redis-backed distributed rate limiting and short-TTL caching for member directories with explicit write-through invalidation.
  - Batch the SLA worker query with `FOR UPDATE SKIP LOCKED` and partition/archive old closed tickets and comments.

## AI usage

- Tool used: Antigravity (AI coding assistant).
- Used for: scaffolding the repository, SQL migration and seed script, Express/TypeScript API layers, SSE/SLA worker, React frontend, Docker Compose setup, unit tests, and documentation.
- Rejected or corrected suggestion: _(to be filled in by the developer)_.
