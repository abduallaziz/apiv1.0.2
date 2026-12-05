# Pending migrations — NOT applied

These files are deliberately kept OUT of `../migrations/` because `npm run migrate` (and the
`start:prod` boot) applies every `.sql` in that folder automatically, and the only database
configured is the shared (very likely production) Supabase project.

Move a file into `../migrations/` only after:
1. it has been applied to an isolated Supabase test project (apply twice to prove idempotency);
2. its integration specs pass via `npm run test:integration` (guard-protected);
3. the owner confirms the deploy plan (see `docs/MIGRATION_DESIGN_P0_P1_P2.md`).

Status (2026-11-11) — written, UNVERIFIED on any database:
| file | state |
|---|---|
| 258_billing_payment_idempotency | written |
| 259_fn_checkout_dine_in_table_v2 | written |
| 260_loyalty_refund_path | written |
| 261_sales_return_reversals | not written (needs the full body of fn_create_sales_return, 253) |
| 262/263 rpc_tenant_guard_v2 + cutover | not written (needs the bodies of the 15 functions) |
| 264_activity_definitions | written (provisional defaults per section, decision D8) |
| 265_tenant_branch_activities | written |
| 340–346 booking engine (phase 3) | written + verified 2026-11-28 on ISOLATED local databases only (legacy data, idempotent re-apply, both orders vs 320–323). NOT applied to any shared/remote DB. Production needs a separate owner approval — see docs/BOOKING_PHASE3_REPORT.md |
| 347/348/349/352 WhatsApp financial engine (phase B) | written + verified 2026-11-29 on ISOLATED throw-away local databases only (wa-financial-engine.integration.spec.ts). 350/351 reserved for phase C. NOT applied to sefay_test, staging or production — see docs/WHATSAPP_PHASE_B_REPORT.md |
| 350/351 WhatsApp messaging engine (phase C) | written + verified 2026-11-29 on ISOLATED throw-away local databases only (wa-messaging-engine.integration.spec.ts). 351 adds an exception-safe trigger on booking_events. NOT applied to sefay_test, staging or production — see docs/WHATSAPP_PHASE_C_REPORT.md |
| 353 WhatsApp void + staff audience / 354 unified notification orchestrator | written + verified 2026-11-29 on ISOLATED throw-away local databases only (notification-orchestrator.integration.spec.ts). Every switch OFF by default. 353 drops the 10-arg fn_wa_message_create before recreating it (no overload). NOT applied to sefay_test, staging or production — see docs/NOTIFICATIONS_UNIFIED_REPORT.md |
| 355 notification closure (recovery checkpoints, in-app unique key, staff-WhatsApp tenant-only, cap lock) | written + verified 2026-11-29 on ISOLATED throw-away local databases only. NOT applied to sefay_test, staging or production — see docs/NOTIFICATIONS_UNIFIED_CLOSURE.md |
| 356 notification wash recovery (state-based car-ready recovery, no time window; one partial index on wash_jobs) | written + verified 2026-11-30 on ISOLATED throw-away local databases only. NOT applied to sefay_test, staging or production — see docs/NOTIFICATIONS_UNIFIED_CLOSURE.md §12 |
| 357 notification batch dispatch (P2: per-tenant permission revision + triggers, lease/fencing batch claim with per-tenant quota, batched in-app deliver; fn_notify_tick same signature) | written + verified 2026-12-01 on ISOLATED throw-away local databases only (notification-batch.integration.spec.ts). Batch path OFF unless NOTIFY_BATCH_DISPATCH_ENABLED=true. NOT applied to sefay_test, staging or production — see docs/NOTIFICATION_PERFORMANCE_P2_REPORT.md |

The API code that uses these objects (idempotency_key writes, webhook event table, v2 checkout,
loyalty refund, activity endpoints) is NOT changed yet: it would fail against a database without them.
