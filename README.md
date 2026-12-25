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

Startup order: `db` (healthy) -> `migrate` (runs SQL migrations `001`–`011` and idempotent seed, exits 0) -> `api` and `worker` -> `web` (waits for healthy `api`).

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

Current test count: `70` passing tests (`api`: `64`, `web`: `6`).

### Trigger an SLA alert
Defaults are `SLA_MINUTES=2` and `SLA_POLL_SECONDS=10` (configurable via env and per-org under **Settings -> SLA Configuration**).

1. **FRT SLA (response speed):** create a `high` or `urgent` ticket. A live countdown appears inside `/tickets/:id` (`FRT SLA`). Adding an Admin/Agent comment or moving the ticket to the configured **FRT Clock Stops At** status stops the clock and shows the elapsed time taken.
2. **Resolution SLA (breach worker):** every ticket receives a `resolution_due_at` from its priority's configured `Resolution SLA (min)`. When an unresolved ticket passes `resolution_due_at`, the separate `worker` atomically sets `overdue_at = now()`, logs `sla_overdue` in `ticket_history`, and emits `ticket.overdue` via `pg_notify` so connected org members receive a live alert banner over `/api/events`.
3. To see a breach quickly during review, open **Settings -> SLA Configuration** as an Admin, set a priority's **Resolution SLA** to `1` minute, create a ticket with that priority, and wait ~70 seconds.

## Architecture

> **Container-level architecture diagram (with numbered data flows):**
> See [`docs/sliqdesk-system-architecture-diagram.drawio.pdf`](./docs/sliqdesk-system-architecture-diagram.drawio.pdf)

```mermaid
flowchart LR
  Browser["Browser (React + Vite)"] --> Web["web (nginx :8080)"]
  Web -->|"/api/*"| API["api (Express :3000)"]
  Web -->|"/api/events (SSE, no buffering)"| API
  API --> Redis[("redis (Redis 7 cache/RL)")]
  API --> DB[("db (PostgreSQL 18)")]
  API -. "LISTEN sliqdesk_events" .-> DB
  Worker["worker (SLA poller)"] --> DB
  Migrate["migrate (SQL 001-012 + seed)"] --> DB
```

- **Routes -> Services -> Repositories**: HTTP/validation lives in routes, business rules and transactions in services, and parameterized SQL in repositories.
- **Database**: PostgreSQL 18 with UUID primary keys, `timestamptz`, `CHECK` constraints, and composite foreign keys scoped by `org_id`.
- **Real-time**: Writes emit `pg_notify('sliqdesk_events', payload)` inside the same transaction; the API `LISTEN`s on a dedicated connection and fans out only IDs/event types to clients matching `org_id`.
- **Uploads**: Images (PNG/JPEG/WebP/GIF, max 2 MB) are stored in PostgreSQL `uploads.data` (`bytea`) and served exclusively through authenticated `GET /api/uploads/:id` scoped by `org_id` with `X-Content-Type-Options: nosniff`.
- **Docker**: `api` and `worker` share the same image; `nginx` serves the React build with `client_max_body_size 5m`, SPA fallback (`try_files`), and `/api/events` buffering disabled.

## Key decisions

| Decision | Choice | Trade-off |
| --- | --- | --- |
| Tenant isolation | `org_id` from session only; required first argument on every tenant-scoped repo function; composite FKs in Postgres | Slightly wider indexes/FKs, in exchange for database-enforced cross-tenant integrity. |
| Cross-org errors | Return `404` instead of `403` for resources (and uploads) in another org | Prevents confirming whether a resource ID exists in another organization. |
| Query layer | Plain `pg` with typed, parameterized SQL | More explicit SQL to write, zero ORM magic to debug or explain. |
| Password hashing | `argon2` (Argon2id) | Strong memory-hard hashing; uses `node:22-bookworm-slim` for reliable prebuilt binaries. |
| Sessions & auth | Server-side sessions in Postgres, 32-byte random token in `HttpOnly`, `SameSite=Lax` cookie, SHA-256 hash stored | One DB lookup per authenticated request, in exchange for immediate revocation and live role/deactivation enforcement. |
| CSRF & rate limiting | `Origin` check + JSON `Content-Type` on state-changing requests; in-memory per-IP limiter on signup/login | Zero extra infra for core build; Redis-backed distributed limiter deferred. |
| Real-time updates | SSE + PostgreSQL `LISTEN`/`NOTIFY` inside the write transaction | Works across multiple API instances without Redis. |
| Background SLA | Separate `worker` runs one atomic `UPDATE ... RETURNING` on `resolution_due_at <= now()` | Survives restarts and avoids duplicate alerts across concurrent workers; slight delay up to `SLA_POLL_SECONDS`. |
| Rich text & XSS safety | Markdown toolbar + safe React JSX renderer (no `dangerouslySetInnerHTML`, `http`/`https` & `/api/uploads/<uuid>` URL allowlist) | No WYSIWYG bloat, zero external editor dependency, and immune to HTML/script injection. |
| Image storage | PostgreSQL `bytea` with 2 MB cap | Works with zero extra infra on `docker compose up`; at 100x load would move to object storage (S3/MinIO) with signed URLs. |
| Routing | Native History API (`pushState`/`popstate`) in `web/src/router.ts` | Supports refresh, Back/Forward, and direct links with zero router dependency. |

## API

All errors share one JSON shape: `{ "error": { "code", "message", "details" } }`.

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Checks API and PostgreSQL connectivity |
| `POST` | `/api/auth/signup` | Public (rate limited) | Creates a new organization and its first Admin user, starts a session |
| `POST` | `/api/auth/login` | Public (rate limited) | Verifies credentials and starts a session |
| `POST` | `/api/auth/logout` | Any | Deletes the current session, emits `session.revoked`, clears cookie |
| `GET` | `/api/auth/me` | Authenticated | Returns the authenticated user, `orgName`, and live role |
| `GET` | `/api/dashboard` | All roles | Org-scoped KPIs, 12-month volume/resolution trend, SLA breakdown, assignee performance (`assigneeId` filter Admin-only) |
| `GET` | `/api/members` | Admin | Lists active members in the organization |
| `POST` | `/api/members` | Admin | Adds a member with a role and temporary password |
| `PATCH` | `/api/members/:id` | Admin | Changes a member's role; guards last active Admin |
| `DELETE` | `/api/members/:id` | Admin | Deactivates member, revokes sessions, unassigns non-closed tickets, closes SSE streams |
| `GET` | `/api/tickets` | All roles | Lists org tickets with `status`, `priority`, `assigneeId`, `search`, allowlisted `sortBy`/`sortDir`, and capped pagination (`pageSize` 1-100) |
| `POST` | `/api/tickets` | Admin, Agent | Creates a ticket; starts FRT and Resolution SLA deadlines from priority policy |
| `GET` | `/api/tickets/:id` | All roles | Views a ticket in the caller's org (`404` for other orgs) |
| `PATCH` | `/api/tickets/:id` | Admin (any), Agent (self/unassigned) | Updates `title`, `description`, `status`, `priority`, or `assigneeId` with transition and closed-ticket guards |
| `GET` | `/api/tickets/:id/comments` | All roles | Lists comments for a ticket in the caller's org |
| `POST` | `/api/tickets/:id/comments` | Admin, Agent | Adds a comment, clearing FRT SLA deadline |
| `GET` | `/api/tickets/:id/history` | All roles | Lists ticket audit history entries in chronological order |
| `GET` | `/api/settings` | Admin | Returns per-priority SLA policies and clock-stop status configuration |
| `PATCH` | `/api/settings/:priority` | Admin | Updates one priority's First Response & Resolution SLA (skips no-op saves; logs history) |
| `PATCH` | `/api/settings/clock-stop` | Admin | Updates FRT & Resolution clock-stop statuses (skips no-op saves; logs history) |
| `GET` | `/api/settings/history` | Admin | Paginated SLA policy & clock-stop change history |
| `GET` | `/api/lookups` | Authenticated | Returns org-configured statuses, priorities, and roles for dynamic UI dropdowns |
| `GET` | `/api/settings/lookups` | Admin | Returns org statuses, priorities, and roles with live usage counts |
| `POST\|PATCH\|DELETE` | `/api/settings/lookups/{statuses\|priorities\|roles}` | Admin | Create/edit/delete custom values; blocks deletion (`409`) if in use or protected (`open`, `closed`, `admin`) |
| `GET` | `/api/settings/audit-logs` | Admin | Paginated shared admin audit log filtered by `entityType` (`status`, `priority`, `role`, `member`) |
| `POST` | `/api/uploads` | Admin, Agent | Uploads an image (PNG/JPEG/WebP/GIF, max 2 MB) via base64 JSON |
| `GET` | `/api/uploads/:id` | Authenticated | Serves an image belonging to the caller's org (`404` for other orgs) |
| `GET` | `/api/events` | Authenticated | SSE stream for org-scoped real-time events (IDs + type only) |

## Implementation status

### Required items (from the brief)
| Requirement | Status | Notes |
| --- | --- | --- |
| Accounts & orgs (signup, login, logout, member management) | Done | Transactional signup, Argon2id, hashed DB sessions, live role lookup, `FOR UPDATE` last-Admin guard. |
| Roles & server-side permissions | Done | Pure `permissions.ts` matrix enforced server-side with unit tests; cross-org returns `404`. |
| Tickets & comments (transitions, closed rule, filters, pagination) | Done | Pure `tickets.rules.ts`, SQL `status <> 'closed'` race guard, joins (no N+1), capped pagination. |
| Real-time updates (SSE, org-scoped) | Done | Transactional `pg_notify`, dedicated `LISTEN` client with reconnect, stream close on logout/removal. |
| Background SLA worker | Done | Atomic `UPDATE ... RETURNING` in separate `worker` container; emits `ticket.overdue` in same transaction. |
| Frontend (auth, list, detail, comments, members, live updates) | Done | Role-aware controls, URL routing, collapsible sidebar, live SSE refetch and SLA alert banner. |
| Docker Compose one-command startup | Done | Last clean-clone verification ran at Phase 8; re-verify clean clone after merging `dev` to `main` before submitting. |
| Seed data (2 orgs, 3 roles each, sample tickets) | Done | Idempotent `api/src/db/seed.ts` runs automatically after migrations on startup. |
| Unit tests & linting | Done | One command each (`npm test`, `npm run lint`, `npm run format:check`, `npm run typecheck`); 70 unit/route tests passing. |
| Public GitHub/GitLab repository | Partial | Repository exists under `Karthikeyan000/sliqdesk` as private with latest features on `dev`; merge `dev` -> `main` and switch to public before submission. |

### Optional extras & additional features added
| Feature | Status | Notes |
| --- | --- | --- |
| Multi-instance real-time (`pg_notify` + `LISTEN`) | Done | Works across multiple API instances without Redis. |
| Audit log (ticket history + SLA settings + shared `audit_logs`) | Done | Dedicated `ticket_history` (with clickable `#n` comment links), paginated `organization_settings_history`, and shared `audit_logs` for admin configuration changes. |
| Configurable Statuses, Priorities & Roles (`/settings/lookups`) | Done | Per-org tables with composite same-org FKs (`012_configurable_lookups.sql`), inline edit, dynamic dropdowns across the app via `GET /api/lookups`, and `409` delete protection showing exact usage counts/places. |
| Role-aware Dashboard (`/dashboard`) | Done | KPI cards (Admin/Viewer vs Agent), Year/Month/Admin-only Assignee filters, inline SVG Monthly Volume & Resolution Rate chart, SLA Tracking donut, and Assignee Performance table. |
| Priority-based SLA & Clock Stop configuration (`/settings/sla`) | Done | Separate targets for `urgent`/`high`/`medium`/`low`, org-wide FRT & Resolution clock-stop status dropdowns, no-op save guards, live dual FRT + Resolution timers on `/tickets/:id`, and always-time colored SLA column on `/tickets`. |
| Ticket title/description editing & safe Rich Text | Done | Inline editing for Admin/Agent with ownership & closed-ticket guards; Markdown toolbar with **Write/Preview** toggle, zero `dangerouslySetInnerHTML`. |
| Tenant-isolated image uploads | Done | Copy-paste and file upload in descriptions & comments; stored in Postgres `bytea` (2 MB cap), served with `nosniff`, `404` cross-org. |
| Search & sorting on Tickets and Members tables | Done | Server-side parameterized `ILIKE` search + allowlisted `ORDER BY` (with logical priority order) on `/tickets`; instant search & sorting on `/members`. |
| URL routing, Profile dropdown, Confirmation modals | Done | Real History API routes (`/dashboard`, `/tickets*`, `/members*`, `/settings*`), collapsible sidebar with `SD` icon, org name in topbar, profile avatar popover, and `ConfirmModal` on all submit/destructive actions. |
| Per-org rate limiting | Not done | Signup/login rate limit is currently in-memory per-IP. |
| Redis caching & distributed rate limiting | Done | `redis:7-alpine` caches org-scoped lookups (`org:{orgId}:lookups`) and SLA settings (`org:{orgId}:sla`) with write-through invalidation and backs auth rate limiting; sessions and user roles intentionally stay in PostgreSQL with graceful fallback to Postgres if Redis is unavailable. |
| Integration/E2E tests against live DB | Not done | Optional extra; core logic covered by unit and `supertest` route tests. |
| CI pipeline | Done | GitHub Actions workflow (`.github/workflows/ci.yml`) runs format check, lint, typecheck, tests, and builds on `dev`/`main` pushes and PRs. |

## Assumptions

- **Case-insensitive unique emails globally** (`UNIQUE (lower(email))`), because login accepts email without an org selector.
- **`COOKIE_SECURE=false` by default** so local Docker over `http://localhost:8080` works with no edits; set `COOKIE_SECURE=true` behind HTTPS.
- **Status transitions**: `open` -> `in_progress | resolved | closed`; `in_progress` -> `open | resolved`; `resolved` -> `in_progress | closed`; `closed` -> none.
- **Closed tickets** reject field edits and new comments (enforced in both service and SQL `WHERE status <> 'closed'`).
- **SLA separation**: **FRT SLA** tracks initial response speed (clears on Admin/Agent comment or reaching configured `frt_stop_status`); **Resolution SLA** (`resolution_due_at`) drives overdue breach flagging (`overdue_at`) by the background worker and clears on reaching configured `resolution_stop_status` / `closed`.
- **Viewers** cannot be assigned tickets, edit tickets, comment, or upload images.
- **Member removal** soft-deactivates the account (`deactivated_at`), revokes sessions, closes SSE streams, and unassigns non-closed tickets while preserving comments.
- **Reconnection**: SSE events are not replayed; the frontend refetches on reconnect.

## Next steps (including 100x load)

- Add a live-DB integration test script covering composite FKs, concurrent last-Admin protection, image cross-org isolation, and SSE isolation end-to-end.
- Add a CI workflow running lint, typecheck, tests, and Docker build, plus an assignee dropdown in `TicketDetailPage` (currently quick "Assign to me" / "Unassign" buttons; API supports assigning any active Admin/Agent).
- **At 100x load:**
  - Move uploaded images from PostgreSQL `bytea` to object storage (S3/MinIO) with short-lived signed URLs.
  - Add PgBouncer connection pooling and PostgreSQL read replicas for list/dashboard reads.
  - Switch ticket pagination from `OFFSET` to cursor/keyset pagination on `(created_at, id)`.
  - Move SSE fan-out off Postgres `LISTEN/NOTIFY` to a dedicated pub/sub tier (e.g., Redis Streams or NATS).
  - Add Redis-backed distributed/per-org rate limiting and short-TTL caching with explicit write-through invalidation.
  - Batch the SLA worker query with `FOR UPDATE SKIP LOCKED` and partition/archive old closed tickets, comments, and history rows.

## AI usage

- Tool used: Antigravity (AI coding assistant).
- Used for: scaffolding the repository, SQL migrations (`001`–`012`) and seed script, Express/TypeScript API layers, SSE/SLA worker, React frontend, Docker Compose setup, unit tests, and documentation.
- Rejected or corrected suggestions:
  1. **Lookup edit UX & checkbox alignment:** The initial lookup settings implementation placed create and edit forms inline inside the `LookupsSettingsPage` table. That approach was replaced with dedicated routes (`/settings/lookups/{statuses|priorities|roles}/new` and `/:key`), and checkbox alignment was corrected after the global `label { flex-direction: column }` rule stacked checkboxes above their labels.
  2. **Redis caching & session token length:** During Phase 2 planning we considered shortening session tokens from 32 to 16/24 bytes and adding Redis caching for database load. After reviewing the security and invalidation trade-offs, 32-byte CSPRNG tokens were kept and Redis was deferred so role changes and session revocations stay strongly consistent via PostgreSQL without extra infrastructure.
  3. **Separating FRT vs. Resolution SLA & clock-stop rules:** The initial SLA design used a single high/urgent deadline with hardcoded stop behavior. It was revised to separate **FRT SLA** (response speed) from **Resolution SLA** (overdue breach flagging), make targets configurable per priority, add org-wide clock-stop status dropdowns, and block no-op saves so change history only records real edits.
  4. **Hardcoded enums vs. configurable lookups with delete protection:** Statuses, priorities, and roles were originally hardcoded with PostgreSQL `CHECK` constraints. The design was updated to org-scoped lookup tables with composite same-org foreign keys, a shared `audit_logs` table (separate from `ticket_history`), and `409 Conflict` delete protection reporting every place an item is used.
