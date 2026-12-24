# SliqDesk

Multi-tenant support desk SaaS built with Node.js, Express, TypeScript, PostgreSQL, and React.

## Setup

### Prerequisites
- Docker and Docker Compose (for running the full stack)
- Node.js 22+ and npm (for running lint and tests locally)

### Run with Docker Compose
No `.env` file is required; defaults are configured in `docker-compose.yml` (see `.env.example` for available variables).

```bash
docker compose up --build
```

Services:
- Web UI: `http://localhost:8080`
- API health check: `http://localhost:8080/api/health`

Startup order: `db` (healthy) -> `migrate` (completed successfully) -> `api` and `worker` -> `web` (waits for healthy `api`).

### Seeded logins
Not yet implemented (scheduled for Phase 8).

### Run lint, format check, typecheck, and tests
```bash
npm run lint
npm run format:check
npm run typecheck
npm test
```

### Trigger an SLA alert
Defaults are `SLA_MINUTES=2` and `SLA_POLL_SECONDS=10` (configurable via env).

1. Create a ticket with priority `high` or `urgent` as an Admin or Agent.
2. Do **not** add any comments to it.
3. Wait up to `SLA_MINUTES` + `SLA_POLL_SECONDS` (about 2 minutes 10 seconds with defaults).
4. The `worker` flags `overdue_at` atomically in PostgreSQL and emits `ticket.overdue` via `pg_notify` inside the same transaction, notifying connected org members over `/api/events`.
5. Adding a comment as an Admin or Agent clears both `sla_due_at` and `overdue_at`.

## Architecture

```mermaid
flowchart LR
  Browser["Browser (React + Vite)"] --> Web["web (nginx :8080)"]
  Web -->|"/api/*"| API["api (Express :3000)"]
  Web -->|"/api/events (SSE, no buffering)"| API
  API --> DB[("db (PostgreSQL 18)")]
  Worker["worker (SLA poller)"] --> DB
  Migrate["migrate (one-shot SQL runner)"] --> DB
```

- **Routes -> Services -> Repositories**: HTTP/validation lives in routes, business rules and transactions in services, and parameterized SQL in repositories.
- **Database**: PostgreSQL 18 with UUID primary keys, `timestamptz`, `CHECK` constraints, and composite foreign keys scoped by `org_id`.
- **Docker**: `api` and `worker` share the same image; `nginx` serves the React build and proxies `/api` with buffering disabled for `/api/events`.

## Key decisions

| Decision | Choice | Trade-off |
| --- | --- | --- |
| Repo layout | `api/`, `web/`, `db/migrations/` with separate lockfiles | Clear boundaries and independent Docker build caching, without monorepo tooling overhead. |
| Query layer | Plain `pg` with typed, parameterized SQL | More explicit SQL to write, zero ORM abstraction to explain or debug. |
| Tenant isolation | `org_id` on every business table + composite FKs | Slightly wider indexes and FKs, in exchange for database-enforced cross-tenant integrity. |
| Password hashing | `argon2` (Argon2id) | Strong memory-hard hashing; uses `node:22-bookworm-slim` runtime image for reliable prebuilt binaries. |
| Sessions & auth | Server-side sessions in Postgres, 32-byte random token in `HttpOnly`, `SameSite=Lax` cookie, SHA-256 hash stored | One DB lookup per authenticated request, in exchange for immediate revocation and live role/deactivation enforcement. |
| CSRF & rate limiting | `Origin` check + JSON `Content-Type` on state-changing requests; in-memory per-IP limiter on signup/login | Zero extra infra for core build; Redis-backed distributed limiter deferred to Phase 9. |
| Migrations | Numbered SQL files, each applied in a transaction | Simple, inspectable, atomic per file; no automatic down migrations. |
| Real-time proxy | nginx `/api/events` with `proxy_buffering off` | Required so SSE frames flush immediately without buffering. |

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Checks API and PostgreSQL connectivity |
| `POST` | `/api/auth/signup` | Creates a new organization and its first Admin user, starts a session |
| `POST` | `/api/auth/login` | Verifies credentials and starts a session (rate limited) |
| `POST` | `/api/auth/logout` | Deletes the current session and clears the session cookie |
| `GET` | `/api/auth/me` | Returns the authenticated user and live role |
| `GET` | `/api/members` | Lists active members in the organization (Admin only) |
| `POST` | `/api/members` | Adds a member with a role and temporary password (Admin only) |
| `PATCH` | `/api/members/:id` | Changes a member's role; guards last active Admin (Admin only) |
| `DELETE` | `/api/members/:id` | Deactivates member, revokes sessions, unassigns non-closed tickets (Admin only) |
| `GET` | `/api/tickets` | Lists org tickets with `status`, `priority`, `assigneeId` filters and capped pagination |
| `POST` | `/api/tickets` | Creates a ticket (Admin/Agent); starts SLA clock for `high`/`urgent` |
| `GET` | `/api/tickets/:id` | Views a ticket in the caller's org (`404` for other orgs) |
| `PATCH` | `/api/tickets/:id` | Updates status/priority/assignee with transition, ownership, and closed-ticket guards |
| `GET` | `/api/tickets/:id/comments` | Lists comments for a ticket in the caller's org |
| `POST` | `/api/tickets/:id/comments` | Adds a comment (Admin/Agent), clearing SLA deadline and overdue flag |
| `GET` | `/api/events` | Authenticated SSE stream for org-scoped real-time notifications |

## Implementation status

| Requirement | Status | Notes |
| --- | --- | --- |
| Scaffold, Docker Compose, migrations, lint, test runner | Done | Verified with PostgreSQL 18, `migrate`, `api`, `worker`, `web`, and `argon2` inside Docker. |
| Signup, login, logout, sessions | Done | Phase 2 complete: Argon2id, 32-byte SHA-256 hashed DB sessions, live role lookup, `Origin` + JSON guards, login/signup rate limit, unit tests. |
| Members and RBAC permissions | Done | Phase 3 complete: pure `permissions.ts` matrix, Admin-only member endpoints, `FOR UPDATE` last-Admin guard, session revocation and ticket unassignment on removal, unit tests. |
| Tickets, comments, transitions, filters, pagination | Done | Phase 4 complete: pure `tickets.rules.ts`, org-scoped repos with joins (no N+1), `status <> 'closed'` race guard, filters + capped pagination, SLA deadline lifecycle, unit tests. |
| Real-time updates (SSE) | Done | Phase 5 complete: transactional `pg_notify`, dedicated `LISTEN` client with reconnect, org-scoped `SseHub`, immediate stream close on logout/removal, unit tests. |
| Background SLA worker | Done | Phase 6 complete: atomic `UPDATE ... RETURNING` poller emitting `ticket.overdue` in the same transaction, safe on restarts and multi-worker runs, graceful shutdown, unit tests. |
| Frontend pages | Done | Phase 7 complete: signup/login, ticket list with filters/pagination, ticket detail with comments and SLA banner, Admin members page, live SSE auto-refetch, role-aware controls, Ice Silver / Deep Aubergine / Marigold theme. |
| Seed data | Not done | Planned for Phase 8. |

## Assumptions

- Case-insensitive unique emails across the system (`UNIQUE (lower(email))`), since login uses email without an org selector.
- `COOKIE_SECURE=false` by default so local Docker over `http://localhost:8080` works with no edits; set `COOKIE_SECURE=true` behind HTTPS.
- Soft-deactivation (`deactivated_at`) on `users` preserves comment history when a member is removed.
- `api` uses `node:22-bookworm-slim` instead of Alpine to keep `argon2` installs clean and fast in Docker.

## Next steps

- Phase 2: auth, signup, sessions, and tenant context middleware.
- At 100x load: connection pooling (PgBouncer), read replicas for list queries, cursor-based pagination, dedicated listener/fan-out tier for SSE, and partitioned/batched SLA worker queries with `SKIP LOCKED`.

## AI usage

- Tool used: Antigravity (AI coding assistant).
- Used for: scaffolding Phase 1 repository structure, SQL migration, Express/React boilerplates, Docker Compose, and tooling configs.
- Rejected or corrected suggestion: _(to be filled in by the developer)_.
