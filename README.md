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
Not yet implemented (scheduled for Phase 6). Defaults will be `SLA_MINUTES=2` and `SLA_POLL_SECONDS=10`.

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
| Migrations | Numbered SQL files, each applied in a transaction | Simple, inspectable, atomic per file; no automatic down migrations. |
| Real-time proxy | nginx `/api/events` with `proxy_buffering off` | Required so SSE frames flush immediately without buffering. |

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Checks API and PostgreSQL connectivity |

Auth, members, tickets, comments, and SSE endpoints will be added in Phases 2-5.

## Implementation status

| Requirement | Status | Notes |
| --- | --- | --- |
| Scaffold, Docker Compose, migrations, lint, test runner | Done | Phase 1 complete: schema, transactional migrator, health endpoint, nginx proxy, lint/format/typecheck/tests. |
| Signup, login, logout, sessions | Not done | Planned for Phase 2. |
| Members and RBAC permissions | Not done | Planned for Phase 3. |
| Tickets, comments, transitions, filters, pagination | Not done | Planned for Phase 4. |
| Real-time updates (SSE) | Not done | Planned for Phase 5 (nginx proxy already configured with buffering off). |
| Background SLA worker | Not done | Planned for Phase 6 (worker container scaffold exists). |
| Frontend pages | Not done | Planned for Phase 7 (scaffold shows live `/api/health` status). |
| Seed data | Not done | Planned for Phase 8. |

## Assumptions

- Case-insensitive unique emails across the system (`UNIQUE (lower(email))`), since login uses email without an org selector.
- Soft-deactivation (`deactivated_at`) on `users` preserves comment history when a member is removed.
- `api` uses `node:22-bookworm-slim` instead of Alpine to keep `argon2` installs clean and fast in Docker.

## Next steps

- Phase 2: auth, signup, sessions, and tenant context middleware.
- At 100x load: connection pooling (PgBouncer), read replicas for list queries, cursor-based pagination, dedicated listener/fan-out tier for SSE, and partitioned/batched SLA worker queries with `SKIP LOCKED`.

## AI usage

- Tool used: Antigravity (AI coding assistant).
- Used for: scaffolding Phase 1 repository structure, SQL migration, Express/React boilerplates, Docker Compose, and tooling configs.
- Rejected or corrected suggestion: _(to be filled in by the developer)_.
