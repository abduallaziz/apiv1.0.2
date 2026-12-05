# DESIGN — Wash queue v2: tenant settings, assignment, stations, customer tracking

Status: **ARCHITECTURE REVIEW ONLY.** Nothing here is implemented. No migration, DDL, controller, service or test may be created until the owner sends the exact message **"Approved – Proceed with Implementation"**.

Source: owner decisions taken while building the Android app (sefay-android), 2026-11-17. Android and web already have a working UI on fake data; this document is the backend contract they bind to.

## 1. Architectural audit (what exists today)

- Migration `256_wash_queue.sql` (owner approved 2026-11-09): `wash_jobs`, `wash_job_events`, `fn_create_wash_job`, `fn_wash_job_transition`. Status machine fixed: `waiting → washing → ready → delivered`, `waiting|washing → cancelled`, `ready → washing` (re-wash, manager only).
- `wash_jobs.assigned_worker_id` (a `users.id`), `PATCH /wash-queue/:id/worker` (permission `invoice.create`), `GET /wash-queue/board`. The board does not return the worker name or an image.
- `CarReadyNotifier` interface with a log-only implementation; `ready_notified_at` is stored by the app.
- Gaps against the owner's requirements: no tenant queue settings, one fixed work stage (no drying), no per-stage owner/history, no worker availability rule, no automatic assignment, no work stations, no customer-facing tracking, no push.
- Last migration in the repo: `319_pos_registers.sql`. New files below are numbered from 320 and must be re-checked against the other sessions' migrations before they are written.

## 2. Owner decisions (fixed inputs)

1. The queue is optional per tenant. The owner edits settings on the web; apps only read them.
2. Assigning a worker: manual (cashier or supervisor), automatic (a free worker), or self-claim on a work station page. Methods can be combined.
3. A manually assigned order is locked: nobody else can claim it from a station; only cashier/supervisor can reassign.
4. One owner worker per order per stage. Helping a colleague is informal and never recorded. No "team" concept.
5. A worker is **free** when present (availability `available`) and owns no open order. No free worker: the order stays waiting, unassigned; the first worker who frees up gets the oldest waiting order. Among free workers: fewest open orders, then longest idle, random only on a tie. Optional tenant setting `max_open_per_worker` (default 1).
6. Car wash has two work stages (wash and soap, then dry and polish). Stages are configurable per tenant (restaurant: new → preparing). Each station has its own fixed page on its own device; the cashier/supervisor device sees the full queue with a stage filter.
7. Customer tracking: a QR code on the receipt opens a public page (no login, no app) showing the stages live and a loud "ready" alert. No worker names, prices or customer data on that page.
8. No external services: own domain with SSL, self-hosted Web Push (VAPID). The browser vendors' push gateways are inherent to Web Push and need no account.

## 3. Database design (proposed, migrations 320+)

All new tables: `tenant_id` (RLS `tenant_session_isolation`), `deleted_at`, `service_role` GRANT, `created_at/updated_at`.

### 3.1 `queue_settings` (one row per tenant)
`tenant_id` PK, `queue_enabled bool default true`, `manual_assign_enabled bool default true`, `manual_assign_roles text[] default '{cashier,supervisor,manager,owner}'`, `auto_assign_enabled bool default true`, `auto_assign_present_only bool default true`, `auto_assign_least_load bool default true`, `work_screen_enabled bool default false`, `worker_required_before_start bool default false`, `max_open_per_worker int default 1 check (>=1)`, `tracking_enabled bool default true`, `tracking_expiry_hours int default 6 check (1..72)`.
Read by every role (`GET /wash-queue/settings`); written only by owner/manager (`PATCH`).

### 3.2 `wash_stage_settings` (configurable middle stages)
`tenant_id, key text, label_ar, label_en, sort_order int, is_active bool`, unique `(tenant_id,key)`. System stages stay fixed around them: `waiting` first; `ready`, `delivered`, `cancelled` last. Default seed per tenant: car wash `wash`, `dry`; restaurant `preparing`. At least one active work stage is required (check in the writing function).

### 3.3 `wash_jobs` (alter, backwards compatible)
Add `stage_key text` (current work stage; null while `waiting`, `ready`, `delivered`, `cancelled`) and `stage_started_at timestamptz`. `status` keeps its 5 values; `washing` now means "in a work stage", the stage being `stage_key`. `assigned_worker_id` is kept as the **owner of the current stage** (denormalised from the stage-run row) so the existing board and endpoints keep working.

### 3.4 `wash_stage_runs` (history, one row per job per stage)
`job_id, stage_key, worker_id, claimed_via text check in ('manual','auto','station'), claimed_by (actor), claimed_at, finished_at, duration_seconds`. Unique `(job_id, stage_key)` while not deleted. This replaces the free-text idea of "who worked on it" and feeds reports; `wash_job_events` stays the append-only audit log (new event types `stage_claimed`, `stage_finished`).

### 3.5 `work_stations` (a device's fixed page)
`tenant_id, branch_id, name, stage_keys text[]` (usually one), `is_active`. A station device is bound to one row at setup and shows only orders of those stages.

### 3.6 Worker availability
Audit item before writing: reuse the attendance/check-in data (`present`) if it exists, otherwise a small `worker_presence(user_id, branch_id, state check in ('available','busy','away'), updated_at)`. "Free" = `available` and no open owned stage-run. The state is system-derived (busy while owning) with a manual override by a supervisor.

### 3.7 Customer tracking
- `order_tracking_tokens`: `tenant_id, order_id, job_id null, token_hash` (SHA-256; the raw token of 32 random bytes, base64url, only ever exists inside the QR link), `expires_at, revoked_at`. Expiry = completion/cancellation time + `tracking_expiry_hours`. No listing endpoint.
- `tracking_push_subscriptions`: `token_id, endpoint, p256dh, auth, sent_at` (one push when the job reaches ready; VAPID key pair in environment settings).

## 4. Business rules

1. **Claim** (`fn_claim_stage`): atomic under a row lock. Refused when the stage already has an owner who is not the caller (`WASH_ALREADY_CLAIMED`), when the order is manually assigned to someone else (`WASH_NOT_OWNER`), or when the caller's role is not allowed to assign on behalf of another (`WASH_ROLE_NOT_ALLOWED`). A worker at max open load cannot claim (`WASH_WORKER_AT_CAPACITY`).
2. **Finish stage** (`fn_finish_stage`): only the owner (or an allowed role). Moves to the next active stage with no owner, or to `ready` after the last one. Writes the stage-run duration and events. The next stage's auto-assignment runs in the same transaction.
3. **Auto-assign** (`fn_auto_assign`): runs inside the transaction of every event that can change the picture (job created, stage finished, job cancelled, delivered, presence changed). Takes an advisory lock per tenant+branch. Assigns waiting/unowned stages oldest first to free workers by the order in rule 5 above. Only when `auto_assign_enabled`.
4. **Start requires a worker** only when `worker_required_before_start`: if no worker is given and none is free, the call fails with the stable error `WASH_WORKER_REQUIRED` so the app asks for a manual pick; when not required the job starts unowned.
5. **Reassign**: roles in `manual_assign_roles` only; writes a `worker_assigned` event; releases the lock for the previous owner.
6. **Ready notification**: when the job reaches `ready`, the existing `CarReadyNotifier` is called plus the tracking push (if subscribed). `ready_notified_at` stays as is.
7. **Tracking read**: unknown, expired or revoked tokens return the same 404. The plate is masked, no worker or money fields are ever returned.

## 5. State machine

```
job:   waiting → washing[stage 1] → … → washing[stage n] → ready → delivered
       waiting | washing → cancelled          ready → washing[stage 1]  (re-wash, manager only)
stage: unowned → owned(worker) → finished          (finished feeds the next stage or ready)
```
`delivered` and `cancelled` are terminal. The status check stays enforced in SQL; the TypeScript mirror (`wash-queue.state-machine.ts`) gets the stage rules and its unit tests.

## 6. API contract (proposed)

| Method and path | Who | Purpose |
|---|---|---|
| `GET /wash-queue/settings` | all roles | queue settings and active stages |
| `PATCH /wash-queue/settings` | owner/manager | edit settings |
| `GET/PUT /wash-queue/stages` | read all, write owner/manager | configurable stages |
| `GET/POST/PATCH /wash-queue/stations` | owner/manager | work stations |
| `GET /wash-queue/board` | existing | adds `stage_key`, `worker_id`, `worker_name`, `image` |
| `GET /wash-queue/station/:stationId` | station device | orders of that station's stages |
| `POST /wash-queue/:id/claim` | worker/station | self-claim current stage |
| `POST /wash-queue/:id/finish-stage` | owner/allowed | finish and move on |
| `PATCH /wash-queue/:id/worker` | existing | manual assign/reassign, now rule-checked |
| `GET /public/track/:token` | public, rate-limited | tracking data (ETag for polling) |
| `POST /public/track/:token/push-subscription` | public | store the Web Push subscription |

Public response: `{ tenant_name, order_number, plate(masked), current_stage_key, stages:[{key,label{ar,en},state,at}], is_ready, ready_at }`. Estimated wait is returned only when computed from real stage-run durations.

## 7. Clients bound to this contract

- **Android** (done on fake data): `QueueConfig`, `QueueAuto`, `StationScreen`, `WaitingBoardScreen`, receipt QR (`trackingUrl`). Binding = repository implementations replacing `fake/`.
- **Web**: public tracking page (done, demo token) reads `/api/v1/public/track/:token`; still to build: the owner's queue-settings page (settings, stages, stations).
- **Print templates**: a QR block fed by `tracking_url`.

## 8. Migration matrix (proposed order)

| # | Content | Depends on |
|---|---|---|
| 320 | `queue_settings`, `wash_stage_settings` + seeds | tenants |
| 321 | `wash_jobs` alter, `wash_stage_runs`, new event types, state functions (`fn_claim_stage`, `fn_finish_stage`) | 256, 320 |
| 322 | `work_stations`, presence source (after audit), `fn_auto_assign` | 321 |
| 323 | `order_tracking_tokens`, `tracking_push_subscriptions` | orders |

Each file: idempotent, RLS, grants, rollback note. Tests: unit tests for the state machine and rule engine; DB tests for concurrent claims and auto-assign (two simultaneous claims, no double ownership); e2e for settings read/write permissions and the public endpoint's uniform 404.

## 9. Open decisions for the owner

1. Public link domain and the token expiry hours (default 6).
2. Is Web Push in v1, or the page alone with in-page alerts?
3. Worker availability source: existing attendance or a new presence table (decided in audit item 3.6).
4. Whether `ready`, `delivered`, `cancelled` stay fixed system stages around the configurable middle ones (recommended: yes).
5. Default `max_open_per_worker` (recommended 1).
