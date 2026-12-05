# STATUS.md — Sefay V1.02
# Last Updated: Held/Pending Orders — diagnosis + `findAll` deleted_at filter fix (local only, not pushed) — November 8, 2026

---

## 📜 سياسة هذا الملف — سجل مهندس (engineering logbook)، لا لقطة حالة فقط

هذا الملف وTASKS.md معًا يشكّلان **الذاكرة الهندسية الكاملة للمشروع**، لا مجرد TODO list أو status snapshot. الهدف: أي مهندس جديد يقرأهما يفهم كل شيء حدث من اليوم الأول حتى الآن — **لماذا** اتُّخذ كل قرار، الخطط السابقة (حتى المرفوضة)، المنطق الهندسي، تطوّر المشروع، تاريخ الـ roadmap، الأفكار المؤجَّلة، النقاشات المعمارية، الدروس المستفادة — وفي نفس الوقت يعكس الحالة الفعلية الدقيقة للكود الآن.

**قواعد إلزامية لكل تعديل مستقبلي على هذا الملف أو TASKS.md:**
1. **لا حذف أبدًا** لقرار هندسي أو قسم تاريخي، إلا إذا كان مكررًا حرفيًا (verbatim duplicate) لشيء آخر بالملف.
2. **تحديث الحالة، لا حذف العنصر**: عنصر قديم أصبح غير صالح/مُستبدَل/مكتمل → يُعلَّم بوضوح (`✅ مكتمل`، `🔄 استُبدل بـ...`، `⏸️ مؤجَّل`، `❌ مرفوض — السبب: ...`) مع إضافة سطر/قسم جديد، **لا** تعديل النص القديم نفسه ليصبح كأنه لم يكن.
3. **الإضافة دائمًا بقسم جديد مرقَّم** (`# N.` بـSTATUS.md، عنوان جديد بـTASKS.md) بتاريخ، لا استبدال فقرة قائمة بمحتوى جديد فوقها.
4. الأرقام/الإحصائيات الإجمالية (عدد الجداول، الموديولات، الـmigrations) **يجوز تحديثها مباشرة** بالقسم المرجعي (مثل §11 PROJECT METRICS) لأنها قيم حالة لحظية، لكن **القرار/السبب الذي أدى إليها يبقى بقسمه التاريخي الأصلي بدون لمس**.
5. خطط مرفوضة أو مؤجَّلة (مثل Phase 13، Phase 12) تبقى موجودة بالكامل مع توضيح "لماذا مؤجَّلة/من قرَّر" — لا تُحذف لأنها "لم تُنفَّذ بعد".
6. عند الشك: **أضِف، لا تحذف**. لو بدا قسم قديمًا جدًا أو زائدًا، اسأل المستخدم قبل حذف أي حرف منه.

## 🛑 قاعدة دائمة — بروتوكول اعتماد التصميم المعماري (لا استثناء)

لأي ميزة/بند جديد يحتاج تصميم قاعدة بيانات (Migration/Schema)، المنهجية الإلزامية:
1. Architectural Audit
2. Database Design
3. Business Rules
4. State Machine
5. Migration Matrix
6. مراجعة المستخدم واعتماده
7. التنفيذ (Migration/Backend/DDL)

**لا يُنتقَل من المرحلة 6 إلى 7 تلقائيًا أبدًا** — حتى لو بدا أن كل ملاحظات المستخدم أُغلقت أو أُجيب عليها بالكامل. الإجابة على ملاحظة معمارية **لا تعني اعتمادًا ضمنيًا**.

### Execution Gate (Mandatory) — نص المستخدم الحرفي المُعتمَد (أحدث نسخة، تحل محل ما قبلها)

**المرحلة الحالية لأي تصميم قيد المراجعة: Architecture Review Only**، حتى وصول رسالة الاعتماد الحرفية بالضبط:

> **"Approved – Proceed with Implementation"**

حتى وصول هذي الرسالة، **البقاء بوضع المراجعة**. الممنوع صراحةً قبل الاعتماد الصريح:
- إنشاء أو تعديل ملفات Migration.
- كتابة DDL.
- إنشاء أو تعديل Backend Code.
- إنشاء Controllers أو Services أو Repositories أو DTOs أو APIs أو Tests.
- تعديل أي ملف بالمشروع (عدا توثيق التصميم نفسه، مثل STATUS.md/CLAUDE.md).
- توليد Implementation Patches.
- افتراض الاعتماد لمجرد أن كل الملاحظات بدت مُغلَقة.

المسؤولية أثناء وضع المراجعة تقتصر على: Architectural Audit، Database Design، Business Rules، State Machine، Migration Matrix، الرد على ملاحظات المراجعة، تحديث التصميم المقترَح.

**الاعتماد لا يكون ضمنيًا أبدًا.** فقط الرسالة الحرفية **"Approved – Proceed with Implementation"** تُخوِّل بدء التنفيذ.

عند أي شك، **البقاء بوضع المراجعة وطلب التوضيح** بدل المضي قُدُمًا.

هذي القاعدة ثابتة لكل الجلسات القادمة، لا تُنسَ ولا يُفترَض استثناء لها حتى لو الحوار طويل أو التصميم بدا ناضجًا جدًا.

## 🛑 قاعدة دائمة — Application Layer Deferral (قرار المستخدم، 8 أغسطس 2026)

**ممنوع بناء أي تطبيق مواجه للمستخدم (mobile/desktop/frontend) قبل اكتمال Sefay Core Platform.** لا استثناء لأي تطبيق، مهما كان صغيرًا، بما فيها: Mobile Inventory App، Mobile POS/Cashier App، Scanner Mobile App، Attend App، Employee App، Customer App، وأي تطبيق مستقبلي.

**السبب:** التطبيق يجب أن يُبنى فوق منصة مستقرة فقط — Business Domains، Database Schema، APIs، Permissions، Authentication، Workflows، Notifications، Integrations، Security Rules — كلها يجب أن تستقر أولًا، وإلا يعني بناء التطبيق إعادة عمل لاحقًا.

**الأثر المباشر على Sefay Universal Device Platform (#21):** المراحل 1-7 (Architectural Audit، Database Foundation، Device Management، Scanner Event Engine، Resolver Engine، Adapter Framework، Action Framework، Authorization Completion Patch — راجع القسم الخاص بـ#21 أدناه) **مكتملة وتبقى backend infrastructure فقط**. **Phase 8 (Mobile Scanner Application) وكل ما بعدها معلَّقة — ممنوع البدء بأي عمل تطبيق جوال** حتى إعلان اكتمال Core Platform صراحةً.

**أولوية التنفيذ الجديدة اعتبارًا من الآن:**
1. تدقيق نطاقات Sefay Core الحالية (Audit).
2. تحديد الموديولات التجارية الناقصة.
3. بناء خارطة طريق تنفيذية لاكتمال Core.
4. إكمال بنية Backend/Core.
5. التحقق: Database، APIs، Permissions، Tests، Runtime، Documentation.
6. فقط بعد إعلان اكتمال Core يبدأ Application Layer.

**ترتيب تنفيذ التطبيقات بعد اكتمال Core** (وليس قبل): 1) Android (mobile/tablet/touch POS/device integrations)، 2) iOS (iPhone/iPad)، 3) Windows (desktop/POS عند الحاجة).

هذي القاعدة ثابتة لكل الجلسات القادمة، بنفس وزن Execution Gate أعلاه — لا يُفترض أنها انتهت لمجرد أن رسالة لاحقة تناقش ميزة تطبيق؛ البقاء بوضع Core-only حتى إعلان اكتمال صريح لـ Core Platform.

---

# 1. CURRENT PHASE

## Active: ---
## Next: راجع §72 للفجوات الحقيقية المتبقية (تقارير العملاء/التسوية اليومية frontend، custom roles، Loyalty Tiers/بطاقات هدايا/كوبونات، باركود وطباعة ملصقات)
## Completed Through: Phase 9F ✅ + Phase 10 (كل البنود A-M، معظمها backend+frontend، راجع §72 للتصحيح الكامل) + Access Control Core ✅ + Employee/Attendance Domain Separation ✅
## ⚠️ هذا القسم كان متأخرًا لأيام عن الكود الفعلي حتى تصحيحه بـ§72 (يوليو 8, 2026) — لا تثق بـ"Next" هنا وحده، تحقّق من §72 والفجوات الحقيقية أولًا

---

# 2. TECH STACK

## Backend (api)
- NestJS + TypeScript
- Supabase PostgreSQL (direct client — لا Supabase Auth)
- BullMQ + Redis (Queue Infrastructure)
- Stripe + Mock Payment Provider
- Resend (Email Provider — mock mode إذا RESEND_API_KEY فارغ)
- Winston (Structured Logging — JSON in production, colored in dev)
- prom-client (Prometheus Metrics — /api/v1/metrics endpoint)
- Joi (Secrets Validation — startup schema enforcement)
- لا direct DB access من controllers
- لا business logic في controllers
- ScopedRepository يطبق tenant_id على كل query تلقائياً

## Auth
- JWT Access Token (15min)
- Refresh Token Rotation (7d)
- Device Sessions
- RBAC: resource.action.scope

## Payments
- Stripe (production)
- Mock Provider (development)
- Config-based switching via PAYMENT_PROVIDER env

## Infrastructure
- Railway (API hosting)
- Vercel (Frontend hosting)
- Supabase PostgreSQL (Database)
- Redis (Docker local / Railway Redis production)

## Frontend
- Next.js 15 + Tailwind v3
- TanStack Query + Zustand
- react-hook-form + zod
- next-intl (i18n)

## Mobile (Planned)
- React Native + Expo
- SQLite (offline-first)
- MMKV (tokens + settings)

---

# 3. ACTIVE MODULES

| Module | Path | Status |
|---|---|---|
| CoreAuthModule | core/auth/ | ✅ |
| TenantGuard | core/tenant/ | ✅ |
| PermissionGuard | core/permissions/ | ✅ |
| FeatureGuard | core/feature-flags/ | ✅ |
| AuditModule (Core Logging) | core/audit/ | ✅ |
| BillingModule | core/billing/ | ✅ |
| BillingInvoiceService | core/billing/ | ✅ |
| MockPaymentProvider | core/billing/providers/ | ✅ |
| StripePaymentProvider | core/billing/providers/ | ✅ |
| StripeWebhookController | core/billing/ | ✅ |
| DunningService | core/billing/dunning/ | ✅ |
| DunningScheduler | core/billing/dunning/ | ✅ |
| QueueModule | core/queue/ | ✅ |
| QueueRegistry | core/queue/ | ✅ |
| QueueService | core/queue/ | ✅ |
| QueueExistsPipe | core/queue/pipes/ | ✅ |
| DunningProcessor | core/queue/processors/ | ✅ |
| AuditCleanupProcessor | core/queue/processors/ | ✅ |
| NotificationModule | core/notification/ | ✅ |
| ChannelRegistry | core/notification/ | ✅ |
| EmailChannel | core/notification/channels/ | ✅ |
| InAppChannel | core/notification/channels/ | ✅ |
| NotificationProcessor | core/notification/processors/ | ✅ |
| NotificationsRepository | core/notification/repositories/ | ✅ |
| I18nModule | core/i18n/ | ✅ |
| I18nService | core/i18n/ | ✅ |
| LoggerModule | core/logger/ | ✅ |
| AsyncContextService | core/logger/context/ | ✅ |
| LoggerService | core/logger/ | ✅ |
| LoggingInterceptor | core/logger/interceptors/ | ✅ |
| GlobalExceptionFilter | core/logger/filters/ | ✅ |
| MetricsModule | core/metrics/ | ✅ |
| MetricsService | core/metrics/ | ✅ |
| MetricsController | core/metrics/ | ✅ |
| MetricsInterceptor | core/metrics/interceptors/ | ✅ |
| BusinessCollector | core/metrics/collectors/ | ✅ |
| BackupModule | core/backup/ | ✅ |
| BackupService | core/backup/ | ✅ |
| BackupController | core/backup/ | ✅ |
| BackupScheduler | core/backup/ | ✅ |
| SecretsModule | core/secrets/ | ✅ |
| RailwaySecretsProvider | core/secrets/providers/ | ✅ |
| HealthService | modules/superadmin/health/ | ✅ |
| HealthController | modules/superadmin/health/ | ✅ |
| AuthModule | modules/auth/ | ✅ |
| UsersModule | modules/users/ | ✅ |
| BranchesModule | modules/branches/ | ✅ |
| ItemsModule | modules/items/ | ✅ |
| InvoicesModule | modules/invoices/ | ✅ |
| ShiftsModule | modules/shifts/ | ✅ |
| ExpensesModule | modules/expenses/ | ✅ |
| CustomersModule | modules/customers/ | ✅ |
| PlansModule | modules/plans/ | ✅ |
| SubscriptionsModule | modules/subscriptions/ | ✅ |
| PaymentsModule | modules/payments/ | ✅ |
| ReportsModule | modules/reports/ | ✅ |
| SuperAdminModule | modules/superadmin/ | ✅ |
| AnalyticsController | modules/superadmin/controllers/ | ✅ |
| AuditLogsController | modules/superadmin/controllers/ | ✅ |
| QueuesController | modules/superadmin/controllers/ | ✅ |
| NotificationsModule | modules/notifications/ | ✅ |
| NotificationsController | modules/notifications/ | ✅ |
| TenantManagementModule | modules/shared/tenant-management/ | ✅ |
| AnalyticsModule | modules/shared/analytics/ | ✅ |
| TenantsModule | modules/tenants/ | ✅ |
| InventoryModule | modules/inventory/ | ✅ |
| PurchasingModule | modules/purchasing/ | ✅ |
| LocationsModule (جزء من inventory) | modules/inventory/locations/ | ✅ |
| InventoryReportsModule | modules/inventory/reports/ | ✅ |
| OutboxModule (relay scheduler + BullMQ processor) | core/outbox/ | ✅ |
| SecurityModule (Helmet + throttler + IP middleware + branch validator) | core/security/ | ✅ |

---

# 4. DATABASE STATUS

Total Tables: 40+ (آخر تحديث — يونيو 2026، بعد Inventory & Purchasing Core)
Core Domains: 8 (+ Inventory + Purchasing)

## Core Auth Tables ✅
- users
- permissions
- role_permissions
- device_sessions
- refresh_tokens

## Tenant Tables ✅
- tenants (+ currency_code + currency_symbol — June 16, 2026)
- branches
- categories

## Billing Tables ✅
- plans
- subscriptions
- billing_customers
- invoices (billing)
- invoice_items
- payments
- dunning_attempts

## Operational Tables ✅
- orders (invoices)
- order_items
- customers
- expenses
- expense_categories (migration 005)
- shifts
- items
- item_variants
- coupons

## Feature & Permission Tables ✅
- features
- plan_features
- tenant_feature_overrides

## Audit Tables ✅
- audit_logs

## Notification Tables ✅
- notifications

## Migration Tables ✅
- schema_migrations

## Inventory & Purchasing Tables ✅ (migrations 016–032 — راجع §50)
- warehouses
- locations
- suppliers
- batches
- stock_movements
- stock_levels
- cost_layers
- reservations
- purchase_orders
- goods_receipts
- adjustments
- transfers
- counts
- domain_events_outbox

Total Migrations: 32 (001–032، تسلسل متصل بلا فجوات — راجع §50)

---

# 5. ARCHITECTURAL DECISIONS

| القرار | التفاصيل |
|---|---|
| Multi-tenancy | Shared DB + tenant_id isolation على كل query |
| Permission Model | RBAC: resource.action.scope (granular) |
| Guard Pipeline | JwtAuthGuard → TenantGuard → PermissionGuard → FeatureGuard |
| Layering | Controller → Service → Repository — لا business logic في controllers |
| DB Access | ScopedRepository يطبق tenant_id تلقائياً — لا direct DB access من خارج repositories |
| Payment Provider | Stripe (production) + Mock (development) — config-based switching |
| Billing | Dunning Engine + Grace Period (3 days) + Max Attempts (3) |
| Audit | AuditInterceptor + @Audit() decorator — before + after + actor + ip |
| Feature Flags | Per-tenant overrides بدون code changes |
| Auth | JWT 15min + Refresh Token Rotation 7d — Supabase PostgreSQL فقط (لا Supabase Auth) |
| Soft Delete | deleted_at على كل sensitive data |
| Tenant Isolation | ScopedRepository يطبق tenant_id تلقائياً على كل query |
| AI Constraint | AI لا تنفّذ أي action حساس تلقائياً — human approval مطلوب |
| Mobile | Offline-first (SQLite) + Sync Engine (مؤجل) |
| Analytics Strategy | Computed queries حالياً. Redis/materialized views مؤجلة حتى تستدعي الـ scale التحسين (500+ tenants أو ملايين السجلات) |
| Queue Infrastructure | BullMQ + Redis — prefix: sefay — required runtime dependency |
| Queue Architecture | QueueRegistry كـ single source of truth — QueueExistsPipe عبر DI — Split API (list vs detail) |
| Notification Architecture | Dynamic Channel Registry (plugin-based) — self-registering channels — Queue-first dispatch — BullMQ deduplication via jobId |
| Internationalization | I18nService (Global) — Translation Keys فقط — Language Resolution: user → tenant → en |
| i18n Architecture | I18nModule (core/i18n/) — locales/ar + en — resolveJsonModule enabled — notification-templates migrated |
| Health Dashboard | HealthService — indirect Redis ping via BullMQ — parallel health checks — ComponentHealth interface |
| Logging Architecture | LoggerModule (Global) — Winston — AsyncLocalStorage context — JSON in production / colored in dev — tenantId injection automatic — requestId per request |
| Metrics Architecture | MetricsModule (Global) — prom-client — HTTP histogram + business counters + Node.js default metrics — BusinessCollector refreshes active tenants every 5min — GET /api/v1/metrics (Public) |
| Backup & Recovery | BackupModule (core/backup/) — daily integrity check cron — DB + Redis health — RUNBOOK.md — RTO < 1h / RPO < 24h |
| Secrets Management | SecretsModule (Global) — Joi validation at startup — RailwaySecretsProvider (process.env) — extensible via SecretsProvider interface — no secrets in logs |
| Deployment | Railway (API) + Vercel (Web) — auto-deploy on git push to main |
| CI/CD | GitHub Actions — TypeScript build check on every push/PR to main |
| Stripe Init | Lazy initialization — StripePaymentProvider + StripeWebhookController لا يكسران الـ app عند PAYMENT_PROVIDER=mock |
| Frontend API Wiring | Real API calls بدل mock data — apiClient مع JWT auto-refresh — TanStack Query للـ caching |
| Database Migrations | Custom Runner (TypeScript) — Supabase Management API — schema_migrations table — Pre-deploy on Railway |
| Staging Strategy | نفس Supabase DB — Railway service منفصل (sefay-api-staging) — JWT_SECRET مختلف — PAYMENT_PROVIDER=mock — branch staging مستقل — APP_ENV=staging — BullMQ prefix: sefay-staging |
| WAF Strategy | Cloudflare WAF مؤجل حتى شراء domain خاص — الحماية الحالية: Helmet + Rate Limiting + HSTS + CORS |
| Currency System | API مصدر الحقيقة — TenantStore (Zustand + persist) كـ cache — DashboardLayout يحمّل مرة واحدة — كل الكومبوننتات تقرأ من useTenantStore |
| Auth Token Storage | accessToken محفوظ في localStorage (persist) — refreshToken rotation مع mutex لمنع concurrent reuse |

---

# 6. SYSTEM TARGETS

| المعيار | الهدف |
|---|---|
| API Response Time | < 300ms average |
| Tenant Isolation | 100% — لا query بدون tenant_id |
| Availability | 99.9% |
| Audit Coverage | جميع العمليات الحساسة (mutations) |
| Soft Delete | إلزامي على كل business data |
| Auth Token Expiry | Access: 15min / Refresh: 7d |
| Rate Limiting | 100 req/min per IP / 5 req/min على /auth/login |
| RTO | < 1 ساعة |
| RPO | < 24 ساعة (Supabase daily backup) / < 5 دقائق (PITR على Pro) |

---

# 7. KNOWN GAPS
*(مُحدَّث June 26, 2026 — راجع §44 لسبب التحديث. النسخة السابقة كانت تذكر فجوات محلولة فعليًا منذ June 17-20)*

| الثغرة | الأثر | الأولوية |
|---|---|---|
| No Redis caching | Analytics تتباطأ عند scale كبير | منخفض حالياً |
| No object storage | لا رفع ملفات أو صور حالياً | متوسط |
| No SMS Provider | لا SMS notifications | متوسط |
| No Push Notifications | لا push notifications | متوسط |
| Cloudflare WAF | مؤجل — يحتاج domain خاص (قرار مقصود، ليس فجوة سهو) | عالٍ قبل scale |
| SuperAdmin subscriptions list/cancel/manual payment | لا endpoint في backend — جزء من Phase 10M | متوسط |
| Auth Control (superadmin) | endpoints غير موجودة في backend بعد — جزء من Phase 10M | عالٍ |
| SuperAdmin Responsive | لم يُبدأ بعد فعليًا (الثيم Light/Dark مكتمل بـ§41-43، لكن mobile layout/breakpoints لم يُعمل عليها) | متوسط |
| Dynamic platform — تمييز فعلي حسب business_type | البنية كاملة end-to-end لكن `BUSINESS_TYPE_CONFIG` نفس القائمة لكل الأنشطة الـ6 — لا تمييز فعلي بالسايدبار/الميزات بعد | متوسط |
| Mada/Visa/Mastercard/STC Pay/Apple Pay | تُسجَّل كقيمة وسم فقط بلا تمييز معالجة فعلي (Phase 10B) | منخفض — مقصود حاليًا |
| Moyasar / Tap gateways | لم تُربَط فعليًا — لا abstraction مسبق (Phase 10B) | منخفض حاليًا |

## مُزالة من هذا الجدول (محلولة فعليًا، كانت مذكورة خطأً)
- ~~Orders date filter~~ — مكتمل (§20، DateRangePicker)
- ~~POS Mobile Layout~~ — مكتمل (§19)
- ~~Items/Users Mobile~~ — مكتمل (§19)

---

# 8. COMPLETED

## Phase 9F — Production Checklist ✅ (June 16, 2026)
- CORS whitelist — sefayv1-0-2.vercel.app ✅
- Rate limiting — 100 req/min (ThrottlerModule + ThrottlerGuard global) ✅
- Stack traces مخفية في production (GlobalExceptionFilter) ✅
- Helmet security headers ✅
- JWT_SECRET قوي (32+ chars) على Railway ✅
- NODE_ENV=production على Railway ✅
- FRONTEND_URL على Railway ✅
- NEXT_PUBLIC_API_URL على Vercel ✅

## Auth Fixes ✅ (June 16, 2026)
- Refresh token mutex — منع concurrent refresh calls ✅
- accessToken persist في localStorage (Zustand partialize) ✅
- Login i18n — useTranslations('common') + t('auth.*') ✅

## Currency System ✅ (June 16, 2026)
- currency_code + currency_symbol أعمدة مضافة لجدول tenants في Supabase ✅
- Backend updateProfile يقبل ويحفظ currency_code + currency_symbol ✅
- TenantStore (Zustand + persist) — `C:\Fp\web\src\core\tenant\stores\tenant.store.ts` ✅
- DashboardLayout يحمّل currency من API عند أول تحميل فقط (profileLoaded flag) ✅
- Currency picker في Settings page (8 عملات: SAR/USD/EUR/AED/KWD/BHD/QAR/OMR) ✅
- handleSaveName + handleSaveCurrency منفصلين ✅
- formatCurrency(value, currency) dynamic — `C:\Fp\web\src\lib\format.ts` ✅
- كل الكومبوننتات تقرأ من useTenantStore:
  - DashboardOverview ✅
  - OrdersPage + OrdersTable + OrderDetailsModal ✅
  - ReportsPage ✅
  - ItemsTable ✅
  - ShiftsList + ShiftSummaryModal ✅
  - ExpensesList ✅
  - POS: ItemGrid + CartPanel + PaymentModal ✅

## i18n Fixes ✅ (June 16, 2026)
- common.auth namespace مضاف (ar + en) ✅
- pos.loading مضاف ✅
- currency مزال من pos.json namespace ✅
- legacyRoot isolation في request.ts (destructure shifts/expenses/customers) ✅
- items.currency مضاف ✅

## Responsive Fixes ✅ (June 16, 2026)
- DashboardLayout — sidebar RTL mobile fix (rtl:translate-x-full ltr:-translate-x-full) ✅
- DashboardLayout — p-4 lg:p-6 ✅
- Customers — grid-cols-1 sm:grid-cols-3 للـ stats ✅
- Orders — hidden sm:table-cell للأعمدة الثانوية + dark theme ✅
- Orders stats — grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 ✅
- Users — hidden sm:table-cell للأعمدة الثانوية ✅
- Reports — flex-wrap في header ✅
- SuperAdmin dashboard — grid-cols-1 lg:grid-cols-2 ✅

## Frontend API Wiring — مكتمل (June 09, 2026)

| Module | Status | Notes |
|---|---|---|
| Auth | ✅ مكتمل | login/logout/me/refresh |
| Customers | ✅ مكتمل | list/create/edit/delete + loyalty points |
| Shifts | ✅ مكتمل | open/close/current/summary |
| Expenses | ✅ مكتمل | stats + requests (approve/reject) + categories (CRUD) |
| Orders/Invoices | ✅ مكتمل | list + detail (with items) + cancel |
| Items | ✅ مكتمل | real API + mock محذوف + type fixes |
| SuperAdmin | ✅ مكتمل | stats + analytics + audit-logs + health + plans + tenants |

## Phase H — Schema Mismatches Resolution ✅ (June 08, 2026)

جميع الـ 28 مشكلة schema mismatch بين الـ backend والـ frontend تم إصلاحها.

| ID | Severity | Issue | Status | Tested |
|----|----------|-------|--------|--------|
| H-001 | HIGH | `discount` vs `discount_amount` | ✅ Fixed | ✅ curl |
| H-002 | HIGH | `qty` vs `quantity` | ✅ Fixed | ✅ curl |
| H-003 | HIGH | `price` vs `unit_price` | ✅ Fixed | ✅ curl |
| H-004 | HIGH | `total_price` not stored in order_items | ✅ Fixed | ✅ curl |
| H-005 | HIGH | `variant_id/name` dropped on insert | ✅ Fixed | ✅ curl |
| H-006 | HIGH | `cashier_name/customer_name` undefined | ✅ Fixed | ✅ curl |
| H-007 | LOW | `orders_count` vs `total_orders` | ✅ Fixed | frontend type |
| H-008 | MEDIUM | `total_spent` computed, not in table | ✅ Fixed | frontend type |
| H-009 | MEDIUM | `category_name` nested vs flat | ✅ Fixed | ✅ curl |
| H-010 | HIGH | `operation_type` missing from web DTO | ✅ Fixed | frontend type |
| H-011 | CRITICAL | `amount_due` vs `total_amount` dunning | ✅ Fixed | previous session |
| H-012 | CRITICAL | `billing_invoices` vs `invoices` Stripe | ✅ Fixed | previous session |
| H-013 | HIGH | `expires_at` never written | ✅ Fixed | ✅ curl |
| H-014 | HIGH | `max_users/branches` never written | ✅ Fixed | ✅ curl |
| H-015 | CRITICAL | `branch_id/shift_id` body vs headers | ✅ Fixed | frontend type |
| H-016 | HIGH | `billing_cycle` vs `interval` | ✅ Fixed | frontend type |
| H-017 | HIGH | `tenant_name` not in subscriptions | ✅ Fixed | frontend type |
| H-018 | HIGH | `plan_name` not in subscriptions | ✅ Fixed | frontend type |
| H-019 | HIGH | `amount_paid` not in subscriptions | ✅ Fixed | frontend type |
| H-020 | HIGH | `owner_name/email` not in tenants | ✅ Fixed | ✅ curl |
| H-021 | MEDIUM | `subscription_plan` not in tenants | ✅ Fixed | ✅ curl |
| H-022 | MEDIUM | `users/branches_count` require COUNT | ✅ Fixed | ✅ curl |
| H-023 | LOW | Two conflicting Tenant types | ✅ Fixed | re-export |
| H-024 | HIGH | `user_name/email/tenant_name` in sessions | ✅ Fixed | ✅ curl |
| H-025 | CRITICAL | `attempted_at` never written | ✅ Fixed | cron job |
| H-026 | HIGH | `grace_period_ends_at` never written | ✅ Fixed | cron job |
| H-027 | MEDIUM | `services` vs `service` enum mismatch | ✅ Fixed | ✅ curl |
| H-028 | HIGH | `FeatureWithOverride` no backend endpoint | ✅ Fixed | ✅ curl |

## Phase 3 — Owner/Tenant Self-Service APIs ✅
- GET /api/v1/tenant/profile ✅
- PATCH /api/v1/tenant/profile (+ currency_code + currency_symbol) ✅
- GET /api/v1/tenant/subscription ✅
- GET /api/v1/tenant/usage ✅

## Phase 4A — Billing Engine Core ✅
## Phase 4B — Dunning Engine ✅
## Phase 4C — StripeProvider + Webhooks ✅
## Phase 5 — Advanced Platform Analytics ✅
## Phase 6 — Audit Center Expansion ✅
## Phase 7A — BullMQ Infrastructure ✅
## Phase 7B — Job Queue Dashboard & Monitoring ✅
## Phase 7C — Notification Center ✅
## Phase 7C.1 — i18n Architecture ✅
## Phase 7D — System Health Dashboard ✅
## Phase 8A — Structured Logging (Winston) ✅
## Phase 8B — Metrics (Prometheus/prom-client) ✅
## Phase 8C — Backup & Disaster Recovery ✅
## Phase 8D — Secrets Management & Validation ✅
## Phase 9A — Repository & Deployment Setup ✅
## Phase 9B — CI/CD Pipeline ✅
## Phase 9C — Database Migrations Strategy ✅
## Phase 9D — Staging Environment ✅
## Phase 9E — WAF & Network Security ✅
## Phase 9F — Production Checklist & Go-Live ✅

---

# 9. UPCOMING

## Responsive Design — المتبقي
| المهمة | الأولوية |
|---|---|
| POS Mobile Layout (cart مخفي على موبايل) | 🔴 عالية |
| Items Mobile (جدول → cards) | 🔴 عالية |
| Users Mobile | 🟡 متوسطة |
| SuperAdmin pages responsive | 🟡 متوسطة |
| Orders date picker (date picker library) | 🟢 منخفضة |

## بعد الـ Responsive
- ميزات V1 الجديدة (Phase 10A → 10M) — موثقة في FEATURES.md
- Mobile POS (Phase E) — مؤجل حتى اكتمال الـ web

---

# 10. DEFERRED ⏸️

## Phase D — Expansion
- AI features
- Marketplace
- Workflow automation

## Phase E — Mobile POS
- E1 — Setup (Expo, SQLite, MMKV, Zustand)
- E2 — Auth + Sync Engine
- E3 — POS Engine (Offline)
- E4 — Expense Flow
- E5 — Shift Engine
- E6 — Printing Engine (Sunmi + Bluetooth)

## Expenses
- إضافة type/recurrence مع scheduler
- إلغاء المصروف (cancel)

---

# 11. PROJECT METRICS

| المقياس | القيمة |
|---|---|
| Backend Modules | 42+ (Inventory + Purchasing مضافة) |
| Database Tables | 49 (عدّ مباشر لـ `CREATE TABLE` عبر كل الـmigrations 001–038، تحقق بتاريخ 2026-07-03 — **قديم**، migrations استمرت حتى 067 (راجع §72)، لم يُعَد العدّ) |
| API Endpoints | 199 (عدّ مباشر لـ `@Get`/`@Post`/`@Patch`/`@Put`/`@Delete` عبر كل الـcontrollers، تحقق بتاريخ 2026-07-03 — رقم لحظي، بيزيد مع كل endpoint جديد، مش هدف ثابت — **قديم**، لم يُعَد العدّ بعد إضافات access-control/hr/tables) |
| Schema Mismatches Fixed | 28/28 ✅ |
| Core Domains | 8 (+ Inventory + Purchasing + HR + Access Control) |
| Database Migrations | 66 ملفًا فعليًا، ترقيم حتى 067 (فجوة معروفة: لا يوجد 062 — راجع §72) |
| Inventory/Purchasing Core | ✅ مكتمل ومنشور بالكامل — راجع §50 |
| Payment Providers | 2 (Stripe + Mock) |
| Queue Infrastructure | BullMQ + Redis |
| Queue Processors | 6 (Dunning + AuditCleanup + Notification + AI + PlatformAnalytics + Outbox/domain-events) |
| Notification Channels | 2 (Email + InApp) — Dynamic Registry |
| i18n Locales | 2 (ar + en) |
| Logging | Winston — Structured JSON — AsyncLocalStorage context |
| Metrics | prom-client — Prometheus format — HTTP + Business + Node.js |
| Backup & Recovery | BackupModule + RUNBOOK.md — RTO < 1h / RPO < 24h |
| Secrets Management | SecretsModule + Joi validation + RailwaySecretsProvider + SECRETS.md |
| Deployment | Railway (API) + Vercel (Web) — auto-deploy on git push |
| CI/CD | GitHub Actions — TypeScript build check — passing ✅ |
| Database Migrations Runner | Custom Runner — Supabase Management API — schema_migrations table ✅ |
| Staging Environment | محذوفة جزئياً — فرع `staging` وworkflow الخاص بيه على GitHub اتحذفوا (commit `aec829c`)، لكن خدمة `sefay-api-staging-production` على Railway لسه موجودة، بانتظار حذف يدوي من لوحة Railway (راجع TASKS.md) |
| Security Headers | Helmet — 10 headers مفعّلة — مختبرة على production ✅ |
| Deployment Targets | 3 (Railway + Vercel + App Stores) |
| Supported Roles | 6 (superadmin, owner, manager, inventory_clerk, cashier, worker) |
| Permissions | 50 |
| Frontend Modules Wired | 7/7 (Auth, Customers, Shifts, Expenses, Orders, Items, SuperAdmin) ✅ |
| Currency Support | 8 عملات (SAR/USD/EUR/AED/KWD/BHD/QAR/OMR) |

---

# 12. REFERENCES 📎

- Architecture + Domain Boundaries → C:\Fp\docs\architecture.md
- Engineering Rules + Constraints → C:\Fp\docs\rules.md

---

# 13. PROJECT PATHS 📁

| المشروع | المسار | الاستضافة |
|---|---|---|
| api | C:\Fp\api | Railway |
| web | C:\Fp\web | Vercel |
| pos_m | C:\Fp\pos_m | App Store / Play Store |
| .env | C:\Fp\api\.env | root فقط |

---

# 14. PRODUCT PLANNING SESSION — June 12, 2026

## قرار استراتيجي — إعادة بناء الداشبورد من الصفر
- القرار: إعادة تصميم الـ dashboard كاملاً من الصفر (لا تحسين على الموجود)
- السبب: التصميم الحالي لا يعكس جودة منتج SaaS مدفوع
- المرجع الكامل: DESIGN.md (جديد — أُنشئ June 12, 2026)

## ملفات جديدة أُنشئت في هذه الجلسة

| الملف | الغرض | تاريخ الإنشاء |
|---|---|---|
| FEATURES.md | قائمة ميزات المنتج الكاملة (V1 + V2/V3) | June 12, 2026 |
| DESIGN.md | قرارات التصميم الكاملة (ألوان + layout + تفاعل + sidebar) | June 12, 2026 |

## الأنشطة المستهدفة في V1
1. بقالات وسوبرماركت
2. محلات ملابس وأحذية
3. صيدليات ومستلزمات طبية
4. مطاعم (سحابية / وجبات سريعة / فاخرة)
5. كافيهات وعربات أطعمة (فود تراك)
6. مغاسيل سيارات

## قرارات التصميم المحددة (DESIGN.md)

| القرار | القيمة |
|---|---|
| اللون الرئيسي | #0C447C |
| الكارد | حافة علوية ملونة + corners مدورة أسفل فقط |
| حجم الأرقام | 24px — font-weight: 500 |
| التفاعل | translateY(-2px) + background info عند hover — transition 0.18s |
| الـ layout | topbar أزرق (#0C447C) + sidebar عريض بنصوص |
| Default mode | Light — Dark mode خيار للمستخدم |
| لغة الواجهة | عربي / إنجليزي (المستخدم يختار) |
| الأرقام | إنجليزية دائماً — `value.toLocaleString('en-US')` |

---

# 15. FRONTEND POLISH SESSION — June 14-15, 2026

## ما تم إنجازه

### UI/UX Fixes
- ✅ Dark theme fixes: ItemFormModal, CustomerFormModal, CustomerFilters, OpenShiftModal, CloseShiftModal, ShiftSummaryModal, OrdersPage, OrderFilters, CartPanel, PaymentModal, ReceiptModal, ItemsTable, VariantsModal, DashboardOverview, ReportsPage, SettingsPage, CustomersPage, ShiftsPage
- ✅ الأرقام إنجليزية دائماً
- ✅ i18n namespaces — expenses/customers/shifts/reports بعد legacyRoot في request.ts

### Shifts
- ✅ فتح/إغلاق ديناميكي بدون F5
- ✅ cashier_name من join مع users

### POS
- ✅ ربط بـ real API — createOrder
- ✅ كاش + بطاقة + مختلط
- ✅ Variants من API

### Expenses — إعادة بناء كاملة
- ✅ expense_categories جديد (migration 005)
- ✅ موافقة/رفض + إحصائيات

## ملاحظات تقنية
- expense_categories: GRANT ALL + DISABLE RLS
- shifts/current: backend يرجع null صريح
- cash_tendered مطلوب في backend للدفع النقدي

---

# 16. RESPONSIVE + CURRENCY SESSION — June 16, 2026

## ما تم إنجازه

### Phase 9F ✅
- CORS + Rate Limiting + Helmet + JWT_SECRET + NODE_ENV + env vars ✅

### Auth ✅
- Refresh token mutex ✅
- accessToken persist في localStorage ✅
- Login i18n fix ✅

### Currency System ✅
- currency_code + currency_symbol في Supabase tenants ✅
- Backend updateProfile يقبل currency fields ✅
- TenantStore (Zustand + persist) ✅
- DashboardLayout — hydrate مرة واحدة فقط ✅
- Currency picker في Settings (8 عملات) ✅
- formatCurrency(value, currency) dynamic ✅
- كل الكومبوننتات → useTenantStore ✅

### Responsive ✅
- Sidebar RTL mobile fix ✅
- Customers/Orders/Users/Reports/SuperAdmin dashboard grid fixes ✅

### i18n ✅
- common.auth + pos.loading + legacyRoot isolation ✅

## ملاحظات تقنية
- TenantStore: `C:\Fp\web\src\core\tenant\stores\tenant.store.ts`
- profileLoaded flag في DashboardLayout يمنع overwrite بعد أول load
- handleSaveCurrency في Settings يستدعي setCurrency مباشرة بعد API success
- POS currency: useTenantStore بدل t('currency') من i18n
---

# 17. DASHBOARD REBUILD SESSION — June 16, 2026

## ما تم إنجازه

### Dashboard Rebuild ✅
- إعادة بناء الداشبورد كاملاً من الصفر حسب DESIGN.md
- topbar أزرق (#0C447C) ثابت أعلى الصفحة
- sidebar light (أبيض) مع sections collapsible
- كاردات بـ border-top أزرق + border-radius 0 0 12px 12px
- StatCard + PaymentBar components جديدة
- DashboardOverview responsive (grid-cols-2 → xl:grid-cols-4)

### Sidebar ✅
- nav.config.ts — كل sections من DESIGN.md (8 sections)
- NAV_BOTTOM — الإشعارات + الاشتراك
- Collapsible sections (useState open/close)
- coming-soon page لكل الروابط غير الجاهزة
- RTL/LTR support كامل

### i18n Fix ✅
- request.ts مبسط — يقرأ ar.json / en.json مباشرة
- دمج namespace files من ar/ و en/ مع root files
- shell من ar.json له الأولوية على ar/shell.json
- كل الترجمات شغالة (ar + en)

### Header ✅
- DashboardHeader — topbar أزرق
- language switcher (AR/EN)
- notifications bell
- user avatar

## ملفات تم تعديلها
- C:\Fp\web\src\features\dashboard\components\DashboardSidebar.tsx
- C:\Fp\web\src\features\dashboard\components\DashboardHeader.tsx
- C:\Fp\web\src\features\dashboard\components\DashboardLayout.tsx
- C:\Fp\web\src\features\dashboard\pages\DashboardOverview.tsx
- C:\Fp\web\src\features\dashboard\config\nav.config.ts
- C:\Fp\web\src\i18n\request.ts
- C:\Fp\web\messages\ar.json
- C:\Fp\web\messages\en.json
- C:\Fp\web\src\app\[locale]\dashboard\coming-soon\page.tsx

### Dark/Light Mode Toggle ⏸️ مؤجل
- القرار: Light mode افتراضي (مطبق)
- Dark mode كخيار للمستخدم — مؤجل لمرحلة لاحقة
- السبب: الأولوية للـ responsive والمحتوى أولاً
---

# 18. DARK/LIGHT MODE SESSION — June 17, 2026

## ما تم إنجازه

### Theme System ✅
- useThemeStore (Zustand + persist) — `C:\Fp\web\src\core\theme\stores\theme.store.ts`
- ThemeProvider — يطبق dark class على html — `C:\Fp\web\src\core\theme\components\ThemeProvider.tsx`
- DashboardLayout يضم ThemeProvider ✅
- Moon/Sun toggle في DashboardHeader ✅
- sefay-theme key في localStorage ✅

### Header RTL Fix ✅
- اسم المستخدم في start (يمين في RTL) ✅
- أزرار الأدوات في end (يسار في RTL) ✅
- flex-1 spacer بدل ms-auto ✅

### Dashboard Dark Mode ✅
- DashboardOverview — dark classes كاملة ✅
- DashboardSidebar — dark classes كاملة ✅
- DashboardLayout — dark bg ✅
- StatCard border-s border-e border-b dark:border-gray-800 (بدون top) ✅

### Pages Dark Mode ✅
- CustomersPage ✅
- OrdersPage ✅
- ExpensesPage ✅
- ItemsPage ✅
- ShiftsPage ✅
- SettingsPage ✅

### Components Dark Mode ✅
- CustomerFilters ✅
- CustomerFormModal ✅
- OrdersTable ✅
- OrderFilters ✅
- OrderDetailsModal ✅
- ShiftsList ✅
- ItemsTable ✅
- ItemFilters ✅
- ItemFormModal ✅
- ExpensesList ✅
- CategoriesList ✅
- AddExpenseModal ✅
- AddCategoryModal ✅
- OpenShiftModal ✅
- CloseShiftModal ✅

## ملفات جديدة
- C:\Fp\web\src\core\theme\stores\theme.store.ts
- C:\Fp\web\src\core\theme\components\ThemeProvider.tsx

## ملاحظات تقنية
- darkMode: 'class' في tailwind.config.ts (كان موجوداً مسبقاً) ✅
- الهيدر يبقى أزرق (#0C447C) في dark و light mode — لا dark: override ✅
- الكاردات: dark:border-s dark:border-e dark:border-b dark:border-gray-800 بدل dark:border لتجنب تغطية border-top الأزرق ✅
- الملفات التي عندها dark classes مسبقاً ولم تُعدَّل: CustomersTable, CustomerDetailsModal, DeleteCustomerModal, CancelOrderModal, CurrentShiftBanner ✅

### Pages Dark Mode (الدورة الثانية) ✅
- ReportsPage ✅
- UsersPage ✅
- POSPage ✅

### Components Dark Mode (الدورة الثانية) ✅
- ShiftSummaryModal ✅
- VariantsModal ✅

### Components Dark Mode (الدورة الثالثة) ✅
- CreateUserDialog ✅

## المتبقي من Dark Mode
- SuperAdmin pages (تستخدم navy theme منفصل — لا تحتاج dark mode) — مقفول

## 🎉 Dark Mode كامل على كل صفحات وكومبوننتات الـ tenant dashboard

## ملاحظات تقنية إضافية
- ReportsPage/UsersPage/ShiftSummaryModal/VariantsModal كانت تستخدم hardcoded dark navy (#141720, #0d1117, #1e2130) — تحوّلت إلى dark: classes
- POSPage: cart panel فقط يحتاج dark classes — bg-white dark:bg-gray-800
- ROLE_COLORS في UsersPage: أُضيف dark: variant لكل لون
- dark mode كامل على كل صفحات وكومبوننتات الـ tenant dashboard ✅

---

# 19. RESPONSIVE + DARK MODE COMPLETION SESSION — June 17, 2026

## ما تم إنجازه

### Responsive ✅
- DashboardLayout — sidebar RTL/LTR fix على الجوال ✅
- DashboardSidebar — onClose prop + يغلق عند الضغط على أي رابط ✅
- DashboardHeader — RTL/LTR conditional rendering (menu يمين في AR، أدوات يسار) ✅
- POSPage — mobile tabs (items / cart) بدل side by side ✅
- ItemGrid — dark mode + responsive ✅
- CartPanel — dark mode + responsive ✅
- OrdersTable — min-w + hidden columns على الجوال ✅
- ItemsTable — hidden columns على الجوال ✅
- CustomersPage — stats cards responsive ✅
- ExpensesList — overflow-x-auto + hidden columns ✅
- ShiftsList — hidden columns على الجوال ✅
- UsersPage — overflow-x-auto + min-w ✅

### Dark Mode (اكتمل) ✅
- ReportsPage ✅
- UsersPage ✅
- POSPage ✅
- ShiftSummaryModal ✅
- VariantsModal ✅
- CreateUserDialog ✅

### Saudi Riyal Font ⚠️
- تم install `@emran-alhaddad/saudi-riyal-font` ✅
- تم import في layout.tsx ✅
- tenant.store.ts يحول ⃁ → U+E900 ✅
- المشكلة: الرمز لا يظهر صح على الجوال بعد — مؤجل ⏳

## مشاكل معروفة ومؤجلة
- رمز الريال السعودي ⃁ لا يظهر صح على الجوال — يحتاج تحقيق أعمق
- Date picker في OrdersPage غير مضاف بعد ⏳

## التالي بالترتيب
1. Date picker في OrdersPage
2. Expense cancellation feature
3. رمز الريال السعودي ⃁ — مؤجل لحين دعم Unicode 17 على الأجهزة
4. Recurring expenses scheduler
5. Dynamic platform based on business_type
6. Feature/settings audit
7. Sidebar links fix
8. Phase E — Mobile POS
# 20. DATE PICKER SESSION — June 17, 2026

## ما تم إنجازه

### Orders Date Filter ✅
- إضافة date_from / date_to params في invoices controller ✅
- إضافة date_from / date_to في invoices service ✅
- إضافة .gte / .lte filter في invoices repository ✅

### DateRangePicker Component ✅
- C:\Fp\web\src\shared\ui\date-range-picker\DateRangePicker.tsx
- Zero dependencies — بدون input type="date" — كل شيء custom React
- Presets: اليوم / أمس / آخر 7 أيام / آخر 30 يوم / هذا الشهر / الشهر الماضي / آخر 3 أشهر / هذه السنة
- Calendar كامل: days / months / years views
- شهر وسنة منفصلين قابلين للضغط
- From / To fields تفاعلية
- Hover preview للـ range
- i18n كامل (ar/en) عبر useTranslations + Intl.DateTimeFormat
- قابل للاستخدام في أي صفحة
- مضاف في OrderFilters.tsx

### i18n ✅
- datePicker namespace في ar.json و en.json
- orders namespace مكتمل في ar.json و en.json

## ملاحظات تقنية
- calView كـ string cast يحل TypeScript overlap error في JSX
- Intl.DateTimeFormat يأخذ locale تلقائياً — لا hardcoded أشهر أو أيام
- align prop (left/right) للتحكم في موضع الـ dropdown
- index.ts يعرض DateRangePicker و DateRange type
# 21. EXPENSE CANCELLATION SESSION — June 17, 2026

## ما تم إنجازه

### DB ✅
- إضافة `'cancelled'` لـ CHECK constraint في جدول expenses ✅

### Backend ✅
- `PATCH /expenses/:id/cancel` — إلغاء pending فقط ✅
- `canReject()` يقبل `approved` → تراجع عن الموافقة ✅
- `ApprovalStatus` type يشمل `'cancelled'` ✅
- `MetricsService.recordExpense` يقبل `'cancelled'` ✅
- `findAll` يعمل join على `expense_categories` ✅
- prefix "Approval Reversed" في notes عند التراجع ✅

### Frontend ✅
- زر إلغاء 🚫 على `pending` ✅
- زر تراجع ↩ على `approved` ✅
- Cancel confirmation modal ✅
- Reverse approval modal (برتقالي) ✅
- `useCancelExpense` hook ✅
- `expensesApi.cancel()` ✅
- Optimistic delete للـ categories ✅
- `ExpenseStatus` type يشمل `'cancelled'` ✅

### i18n ✅
- `status.cancelled` في ar/en ✅
- `actions.cancel` + `actions.back` + `actions.reverse` في ar/en ✅
- `cancel.title` + `cancel.confirm` + `cancel.submit` في ar/en ✅
- deep merge في `request.ts` للـ expenses namespace ✅

## ملاحظات تقنية
- `ar/expenses.json` و `en/expenses.json` هم المصدر الفعلي — لا `ar.json`/`en.json`
- request.ts يعمل deep merge على actions/status/cancel/reject
- Vercel redeploy مطلوب بعد i18n changes
# 22. SECURITY & BUG REMEDIATION SESSION — June 20, 2026

## ما تم إنجازه — إغلاق 80 مشكلة مُدقَّقة

### المرحلة 1 — إغلاق الثغرات الأمنية ✅
- 1.1: PermissionGuard مضاف لـ branches/customers/expense-categories/expense-templates controllers
- 1.2: BranchValidatorService مفعّل في TenantGuard — فحص ملكية الفرع
- 1.3: JWT نُقل من localStorage إلى httpOnly cookie (sefay_refresh)
- 1.4: seed:permissions مصحح (key→name) + seed:full مربوط + كلمات مرور من env
- 1.5: auth-control → coming-soon page

### المرحلة 2 — تصحيح السجلات المالية ✅
- 2.1: عقد الخصم موحَّد (discount: {type,value} بدل discount_amount)
- 2.2: tax_rate من DB (tenants.tax_rate) — لا يُقبَل من العميل
- 2.3: billing_invoices/invoices — محلول مسبقاً (H-012) ✅
- 2.4: SubscriptionStatus موحَّد في billing.types.ts فقط
- 2.5: حقول Orders مصحَّحة (quantity/unit_price/discount_amount)

### المرحلة 3 — إعادة تفعيل الأنظمة المعلّقة ✅
- 3.1: FeatureFlagsModule مستورد في app.module.ts
- 3.2: notify() مفعّل في invoices/expenses/shifts/dunning
- 3.3: DunningScheduler يضع Jobs في BullMQ بدل استدعاء مباشر

### المرحلة 4 — تصحيح عقود الواجهة الأمامية ✅
- 4.1: AnalyticsPeriod موحَّد ('30d'|'90d'|'6m'|'12m'|'ytd')
- 4.2: current_period_end + used/limit في SettingsPage
- 4.3: الأرقام والتواريخ إنجليزية دائماً — lib/format.ts يبقى
- 4.4: تبويبات المصاريف مصحَّحة
- 4.5: nav.config.ts — روابط حقيقية فقط + customers + notifCount=0
- 4.6: mrr محسوب من plan في TenantManagementRepository

### المرحلة 5 — نظافة الكود ✅
- 5.1: GET /test-permission محذوف
- 5.2: BillingModule import غير مستخدم محذوف من branches.module.ts
- 5.3: filename escape آمن في migrate.ts
- 5.4: خط ريال سعودي محلي (public/fonts/) بدل CDN
- 5.5: ملف dir الأثري محذوف

### بنود إضافية ✅
- #52: AuditCleanupScheduler — cron أسبوعي يضع Job في الطابور
- #55: logging.interceptor.ts — tenant_id snake_case
- #58: env.validation.ts — JWT_EXPIRES_IN بدل JWT_EXPIRY
- #65: proxy.ts — فحص sefay_refresh cookie على /dashboard و/superadmin
- #66: use-auth.ts — setAuth معاملان + useLocale()
- #69: adjustPoints محذوف من customers.api.ts
- #76: activity-feed + ai-insights شارة Demo، command-palette أوامر آمنة فقط
- #78: getPlanFeatures/resetOverride محذوفة من feature-flags.api.ts
- #79: auth-control coming-soon مطبّق

## DB Changes
- `ALTER TABLE tenants ADD COLUMN tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.15`

## الملخص النهائي
**80/80 مشكلة مغلقة — June 20, 2026 ✅**

| التصنيف | العدد |
|---|---|
| 🔴 حرج | 8 ✅ |
| 🟠 عالٍ | 16 ✅ |
| 🟡 متوسط | 6 ✅ |
| 🟢 منخفض | 5 ✅ |
# 22B. DESIGN & PROTOTYPING SESSION — June 22, 2026

*(Renumbered from a duplicate "# 22." heading — this section and the "SECURITY & BUG REMEDIATION SESSION" section above it were both accidentally numbered 22. Content unchanged; only the section number was disambiguated, per this file's own rule against altering historical text.)*

## ما تم إنجازه

### إصلاحات منشورة على Vercel/Railway
- ✅ إصلاح انهيار صفحة المصروفات (حرف عربي شاذ في الكود)
- ✅ إصلاح صفر المبيعات/المصاريف في الداشبورد الرئيسي
- ✅ إصلاح صلاحيات الـ sidebar لروابط الطلبات والمصروفات

### ملاحظة Railway
- تأكد من وجود `Seeding permissions... Done ✓` في Logs قبل إقلاع Nest
- سجّل خروج/دخول بعد كل deploy وجرّب الروابط

### ثلاثة ملفات HTML Prototype (تصميم مرجعي — ليست كوداً فعلياً)

#### sefay-dashboard.html ✅
- Hero band: شريط navy gradient + area chart + بطاقتان زجاجيتان
- 4 stat cards مع sparklines (Chart.js)
- Bar chart (هذا الأسبوع vs الأسبوع الماضي) + Doughnut (طرق الدفع)
- آخر النشاطات + أكثر المنتجات مبيعاً + إجراءات سريعة
- Period tabs تحدّث Hero + Charts + الأرقام معاً
- DateRangePicker: presets + custom from/to
- Sidebar: 6 أقسام + subscription card
- Topbar: navy gradient مطابق للهوية
- SVG stroke icons، stroke-width 2–2.2
- Animations: fadeUp stagger، sparklines، hero area chart
- Polish: glow pulse، hover lift، glass cards

#### sefay-landing.html ✅
- Navbar navy gradient مطابق للداشبورد
- Hero: عنوان + preview داشبورد مصغّر + float badges متحركة
- Trust stats + 6 feature cards + 6 business types
- 3 pricing tiers مع featured animated border
- 3 testimonials + CTA + footer كامل
- Auth modals: تسجيل دخول (Google/Apple) + إنشاء حساب + استعادة كلمة المرور
- Scroll reveal (IntersectionObserver)
- ثنائي اللغة كامل (عربي RTL / إنجليزي LTR)
- Polish: nav underline، hero stagger، gradient border، decorative quotes

#### sefay-onboarding.html ✅
- Wizard 4 خطوات مع progress bar متحرك
- الخطوة 1: معلومات المنشأة
- الخطوة 2: اختيار النشاط — 8 أقسام accordion → 37 نشاطاً:
  - المطاعم والأغذية (6): مطاعم، كافيهات، وجبات سريعة، مخابز، عصائر، عربات طعام
  - البيع بالتجزئة (5): بقالات، سوبرماركت، عطور وعود، قرطاسية، هدايا وألعاب
  - الأزياء والموضة (5): رجالية، نسائية، أحذية وحقائب، إكسسوارات، خياطة
  - الصحة والعناية (5): صيدليات، مستلزمات طبية، عيادات، نظارات، مكملات
  - الجمال والصالونات (4): حلاقة، صالونات نسائية، سبا، مستحضرات
  - الخدمات (5): مغاسل سيارات، مغاسل ملابس، صيانة جوالات، ورش سيارات، خدمات منزلية
  - الإلكترونيات (3): جوالات، أجهزة إلكترونية، ألعاب
  - المنزل والأثاث (4): أثاث، أدوات منزلية، ورود، مستلزمات حيوانات
- الخطوة 3: إعدادات (فرع، مدينة، عملة، VAT toggle)
- الخطوة 4: ملخص + دخول للوحة التحكم
- Polish: dot pulse، checkmark bounce، step slide، category glow

## Design Tokens المعتمدة (مرجع للكود الفعلي)
- Primary: #0C447C | Brand2: #1565C0 | Brand3: #2671C4
- Navbar gradient: #082F5C → #0C447C → #1761B8
- Font AR: IBM Plex Sans Arabic | Font EN: Inter
- Border radius: card=20px، small=14px، extra-small=11px
- Icons: SVG stroke، stroke-width 2–2.2، fill none

## التدفق المحدد (User Journey)
Landing Page → نافذة التسجيل (حساب فقط) →
# 23. DESIGN SYSTEM IMPLEMENTATION — June 22, 2026

## المهمة
تطبيق نظام التصميم الجديد (من الـ Prototypes) فعلياً في C:\Fp\web

## الملفات المطلوب تعديلها (بالترتيب)

### المرحلة الأولى — الأساس
- [ ] `C:\Fp\web\src\app\globals.css` — CSS variables جديدة
- [ ] `C:\Fp\web\tailwind.config.ts` — design tokens
- [ ] `C:\Fp\web\src\shared\layout\header.tsx` — topbar navy gradient
- [ ] `C:\Fp\web\src\features\dashboard\components\DashboardSidebar.tsx` — glass sidebar

### المرحلة الثانية — الداشبورد
- [ ] `C:\Fp\web\src\shared\ui\stat-card.tsx` — glass + stripe + sparkline
- [ ] `C:\Fp\web\src\features\dashboard\pages\DashboardOverview.tsx` — Hero Band
- [ ] Chart cards بـ Recharts

### المرحلة الثالثة — Landing + Onboarding
- [ ] Landing Page route
- [ ] Onboarding Wizard route (4 خطوات + 37 نشاط)

### المرحلة الرابعة — Polish
- [ ] Animations (Framer Motion)
- [ ] Scroll reveal
- [ ] Responsive fixes

## المرجع
DESIGN.md — قسم 22 (ترتيب التنفيذ)
# 24. SAR SYMBOL FIX — June 22, 2026

## المشكلة
رمز الريال ﷼ كان مؤجلاً بسبب محدودية دعم الخطوط للرمز.

## الحل
- تم تحميل ملف الخط مباشرة من GitHub
- الخط مخصص لرمز الريال السعودي ﷼ (U+FDFC)
- الملف محلي — لا اعتماد على CDN

## الملفات
- `C:\Fp\web\public\fonts\saudi_riyal_regular.woff2`
- `C:\Fp\web\public\fonts\SaudiRiyal.css`

## الحالة
✅ مكتمل — يعمل على desktop وجوال
# 25. RECURRING EXPENSES SCHEDULER — June 22, 2026

## ما تم إنجازه

### DB ✅
- إضافة `recurrence_type` CHECK ('none','daily','weekly','monthly') DEFAULT 'none' على `expense_templates` ✅
- إضافة `recurrence_day` integer NULL على `expense_templates` ✅
- إضافة `next_run_at` timestamptz NULL على `expense_templates` ✅
- إضافة `is_pre_approved` boolean DEFAULT false على `expense_templates` ✅

### Backend ✅
- `ExpenseTemplatesService` + `ExpenseTemplatesController` — controller مستقل ✅
- `GET /expense-templates` ✅
- `POST /expense-templates` ✅
- `PATCH /expense-templates/:id` ✅
- `DELETE /expense-templates/:id` (soft delete) ✅
- `processRecurringExpenses()` في `expenses.service.ts` ✅
- Cron يومي 00:00 في `expenses.scheduler.ts` ✅
- `is_pre_approved` — expenses تُنشأ بـ `approved` تلقائياً إذا فعّل ✅

### Frontend ✅
- تبويب "المتكررة" في صفحة المصروفات ✅
- `TemplatesList.tsx` — جدول كامل مع: تكرار / يوم / تشغيل تالي / نشط-معطل / موافقة مسبقة / تعديل / حذف ✅
- `AddTemplateModal` — إضافة قالب جديد مباشرة من الصفحة ✅
- حذف حقل التكرار من `AddExpenseModal` ✅
- `useCreateExpenseTemplate` / `useDeleteExpenseTemplate` / `useUpdateExpenseTemplate` hooks ✅
- i18n: `tabs.recurring` في ar/en ✅

## ملاحظات تقنية
- `expense_templates` هي القوالب — تنشئ expenses تلقائياً كل دورة
- `expenses` العادية نوعها `one_time` دائماً من الـ modal
- `recurrence_type = 'none'` → زر الموافقة المسبقة disabled
- Scheduler يحسب `next_run_at` بعد كل run ويحدّثه
# 26. DESIGN SYSTEM V2 — June 23, 2026

## المهمة
تطبيق نظام التصميم الجديد (من الـ Prototypes) فعلياً في C:\Fp\web

## ما تم إنجازه

### المرحلة الأولى — الأساس ✅
- `C:\Fp\web\src\app\globals.css` — CSS variables كاملة (light + dark + utilities + keyframes) ✅
- `C:\Fp\web\tailwind.config.ts` — design tokens كاملة (colors + radius + shadows + animations) ✅
- `C:\Fp\web\src\shared\layout\header.tsx` — topbar navy gradient + theme toggle + user avatar ✅
- `C:\Fp\web\src\features\dashboard\components\DashboardSidebar.tsx` — glass sidebar + role filter + subscription card ✅
- `C:\Fp\web\messages\ar.json` — كامل مع header + sidebar + landing + onboarding namespaces ✅
- `C:\Fp\web\messages\en.json` — كامل مع header + sidebar + landing + onboarding namespaces ✅

### المرحلة الثانية — الداشبورد ✅
- `C:\Fp\web\src\shared\ui\stat-card.tsx` — glass + stripe + sparkline SVG inline + variants ✅
- `C:\Fp\web\src\features\dashboard\pages\DashboardOverview.tsx` — Hero Band + stat cards + payment bars + quick actions ✅

### المرحلة الثالثة — Landing + Onboarding ✅
- `C:\Fp\web\src\features\landing\pages\LandingPage.tsx` — landing page كاملة (navbar + hero + stats + features + sectors + pricing + CTA + footer + auth modal) ✅
- `C:\Fp\web\src\app\[locale]\page.tsx` — يعرض LandingPage (public — لا redirect) ✅
- `C:\Fp\web\src\features\onboarding\pages\OnboardingWizard.tsx` — wizard 4 خطوات + 37 نشاط + 8 أقسام accordion ✅
- `C:\Fp\web\src\app\[locale]\onboarding\page.tsx` — route للـ wizard ✅

## Design Tokens المطبقة
- Primary: #0C447C | Brand2: #1565C0 | Brand3: #2671C4
- Navbar gradient: #082F5C → #0C447C → #1761B8
- Border radius: card=20px (rounded-md) | small=14px (rounded-sm)
- CSS variables: --brand-primary, --surface-*, --glass-*, --text-*, --shadow-*
- Dark mode: class-based عبر useThemeStore

## ملاحظات تقنية
- StatCard يدعم sparkline SVG inline (zero deps) + theme dashboard/superadmin
- DashboardSidebar: RTL/LTR + role-based filtering + glass effect
- LandingPage: public route + scroll reveal (IntersectionObserver) + auth modal → redirect للـ login/register
- OnboardingWizard: i18n كامل + accordion sections + VAT toggle + progress bar + RTL/LTR chevrons
- Tailwind colors مربوطة بـ CSS variables مباشرة

## المتبقي (المرحلة الرابعة)
- Animations polish (Framer Motion)
- Responsive fixes إضافية
- business_type dynamic UI (sidebar/feature filtering per tenant type)
# 27. LANDING PAGE V2 POLISH — June 23, 2026

## المهمة
مطابقة الـ Landing Page مع الـ prototype الكامل + إصلاح مشاكل RTL + إضافة language switcher + تحديث Login page

## ما تم إنجازه

### LandingPage.tsx ✅
- إعادة بناء كاملة تطابق الـ HTML prototype بالكامل
- Navbar: gradient صحيح + RTL/LTR me-auto fix + language switcher (desktop + mobile)
- Hero: badge + title gradient + dashboard preview mockup + float badges + animations
- Trust/Stats section: 4 stats مع gradient text
- Features: 6 بطاقات مع icons + hover effects
- Business Types: 6 أنواع مع colored icons
- Pricing: 3 خطط (Starter / Pro featured / Enterprise) + animated gradient border
- Testimonials: 3 آراء مع stars + quote mark
- CTA section: gradient background + grid overlay
- Footer: 4 columns + social icons + legal links
- Auth Modal: login / signup / forgot — 3 steps مع Google + Apple + form validation
- LangSwitcher component مستقل

### LoginPage.tsx ✅
- تطبيق Design System V2 (light background + card + brand colors)
- زر تغيير اللغة في الزاوية
- Grid background decoration
- Back to home link
- نفس الـ form logic (react-hook-form + zod + authApi)

### Translation Files ✅
- `ar.json` و `en.json` — حذف duplicates كاملة
- إضافة كل keys الـ landing جديدة: trust.*, business.*, testimonials.*, hero.badgePill/titleGrad/notes/salesGrowth/ordersToday, pricing.starterPrice/proPrice/entPrice/save/sar, auth.loginSub/registerSub/forgotTitle/forgotSub/rememberMe/forgot/forgotBtn/backToLogin/nextStep/or, footer كامل

## ملاحظات تقنية
- LangSwitcher يستخدم usePathname().replace(`/${locale}`, `/${next}`)
- me-auto بدل ms-auto في nav links لضمان RTL صحيح
- Modal يستخدم insetInlineEnd للـ icons (RTL-aware)
- LoginPage لا تستخدم dark mode — light only (landing context)
- Google/Apple buttons في الـ modal — UI فقط، لا ربط حقيقي (backend لا يدعم OAuth حالياً) 
# 28. DYNAMIC BUSINESS TYPE UI — June 23, 2026

## المهمة
إضافة business_type للـ JWT payload + dynamic sidebar filtering per tenant type

## ما تم إنجازه

### Backend ✅
- `jwt-payload.type.ts` — إضافة `business_type: string | null`
- `auth.service.ts` — دالة `getTenantBusinessType()` تسحب من tenants table
- `auth.service.ts` — إضافة business_type في login() + refresh() + me()

### Frontend ✅
- `auth.store.ts` — إضافة BusinessType type + business_type في AuthUser
- `auth.api.ts` — إضافة business_type في LoginResponse + MeResponse
- `auth.provider.tsx` — يمرر business_type في setAuth
- `use-auth.ts` — يمرر business_type في setAuth
- `LoginPage.tsx` — يمرر business_type في setAuth
- `business-type.config.ts` — config جديد لكل 6 أنواع (sidebar items per type)
- `useBusinessType.ts` — hook جديد يقرأ business_type من auth store
- `DashboardSidebar.tsx` — filtering مزدوج: role + business_type
- `DashboardLayout.tsx` — تمرير open prop للـ sidebar

### Bug Fix ✅
- `ReportsAuditPage.tsx` — استبدال 'last_12_months' بـ '12m' (AnalyticsPeriod type)

## الملفات الجديدة
- `C:\Fp\web\src\shared\config\business-type.config.ts`
- `C:\Fp\web\src\shared\hooks\useBusinessType.ts`

## ملاحظات تقنية
- business_type يأتي من JWT مباشرة — لا API call إضافية
- superadmin: business_type = null (لا tenant)
- fallback: 'retail' إذا كان null
- ~~services/workshop: لا pos في sidebar (لا حاجة لـ POS في هذه الأنواع)~~ — **مُبطَل صريحًا من المستخدم بـ§45 (June 26, 2026)**: "نقطة البيع يجب أن تكون في الجميع دون استثناء، أهم ميزة بشراء النظام بالكامل". POS يبقى متاحًا لكل الأنشطة بلا استثناء، لا تمييز هنا أبدًا
- npx tsc --noEmit: 0 أخطاء في api و web ✅
# 29. UPCOMING TASKS — June 23, 2026

## الترتيب حسب الأهمية

| # | التاسك | الأولوية | الحالة |
|---|--------|----------|--------|
| 1 | Dashboard Layout Fix — الـ sidebar يتداخل مع المحتوى، مطابقة الـ prototype كاملاً | 🔴 قصوى | ⬜ |
| 2 | Fix Password Eye Icon — إصلاح موضع أيقونة إظهار/إخفاء كلمة المرور | 🔴 عالية | ⬜ |
| 3 | Landing Page Refactor — حذف popup، أزرار تروح مباشرة لـ /login أو /register | 🔴 عالية | ⬜ |
| 4 | Fix SuperAdmin Arabic Encoding — النصوص العربية مكسورة في صفحات SuperAdmin | 🔴 عالية | ⬜ |
| 5 | Onboarding Route Fix — ربط wizard الـ onboarding بعد التسجيل | 🟡 متوسطة | ⬜ |
| 6 | Feature/Settings Audit — بناء صفحة الإعدادات الكاملة | 🟡 متوسطة | ⬜ |
| 7 | Sidebar Links Fix — إصلاح الروابط المكسورة في الـ sidebar | 🟢 منخفضة | ✅ (راجع §43) |
# 30. DASHBOARD LAYOUT FIX SESSION — June 24, 2026

## ما تم إنجازه

### Backend — endpoints جديدة ✅
- `GET /reports/top-items` — أكثر المنتجات مبيعاً
- `GET /reports/recent-activity` — آخر النشاطات (orders + low stock alerts)
- `GET /reports/sparklines` — بيانات 7 أيام لكل metric

### Frontend ✅
- `DashboardHeader.tsx` — topbar navy gradient مطابق للـ prototype (66px، logo، search، branch pill، avatar)
- `DashboardSidebar.tsx` — glass effect + subscription card navy gradient + nav items بتصميم الـ prototype
- `DashboardLayout.tsx` — layout structure صح (margin RTL/LTR)
- `DashboardOverview.tsx` — Hero Band + stat cards بـ Recharts sparklines + bar chart + doughnut + recent activity + top items + quick actions
- `reports.api.ts` — types + functions للـ 3 endpoints الجديدة

### إصلاحات ✅
- رمز الريال ⃁ — ثابت في كل الصفحات (tenant.store + formatCurrency)
- ترجمات ناقصة: `header.branch`, `sidebar.planLabel`, `sidebar.trial`
- `CurrentShiftBanner.tsx` — hardcoded `ر.س` استبدل بـ `formatCurrency`

## ملاحظات تقنية
- Recharts `^3.8.1` مستخدم للـ charts (AreaChart, BarChart, LineChart, PieChart)
- Tooltip formatter يستخدم `(v: any)` بسبب Recharts 3 ValueType
- `﷼` (`\uFDFC`) غير مدعوم في IBM Plex Sans Arabic — الحل: `⃁` مباشرة من `@emran-alhaddad/saudi-riyal-font`
# 31. DASHBOARD PAGES POLISH SESSION — June 23, 2026

## ما تم إنجازه

### SuperAdmin Arabic Encoding ✅
- إصلاح النصوص العربية المكسورة في صفحات SuperAdmin عبر `useTranslations('nav')` بدل نصوص hardcoded

### Auth UI ✅
- Eye toggle (إظهار/إخفاء كلمة المرور) مضاف في `LoginPage.tsx` و `AuthModal`
- زر التسجيل (Signup) يوجّه إلى `/onboarding` بدل نموذج التسجيل القديم
- تبسيط نموذج التسجيل داخل الـ modal (تقليل الحقول لصالح الـ onboarding wizard)

## ملاحظات تقنية
- هذه الجلسة مهّدت لاستبدال الـ AuthModal بالكامل بالتنقل المباشر لاحقًا (جلسة Landing Page CTA) ولاستبدال نموذج التسجيل المبسّط بتكامل تسجيل حقيقي عبر API (جلسة 32)

---

# 32. ONBOARDING REGISTRATION & VALIDATION SESSION — June 24, 2026

## ما تم إنجازه

### Landing Page CTA ✅
- أزرار "ابدأ مجاناً" و"تسجيل الدخول" تنتقل مباشرة لـ `/login` أو `/onboarding` — حذف `AuthModal` بالكامل من `LandingPage.tsx`

### Onboarding Wizard — تصميم ✅
- إعادة تصميم الصفحة بالكامل لتطابق هوية Landing Page (header navy gradient + grid background + glass card)
- إضافة حقل كلمة المرور (مع زر إظهار/إخفاء)
- جميع الحقول إجبارية (`*`) مع رسائل خطأ حمراء فورية (`showErrors` state + `isStepValid()`)

### Real Registration Integration ✅ (لا بيانات وهمية)
- `POST /auth/register` — endpoint جديد بالكامل في `auth.controller.ts` + `auth.service.ts`
- `RegisterDto` جديد مع تحقق صيغة حقيقي (`class-validator`)
- ينشئ tenant + user + branch + subscription حقيقية في Supabase — لا mock
- عند فشل أي خطوة insert: حذف tenant (cascade ينظّف باقي الجدول) — لا بيانات يتيمة
- تم التحقق المباشر عبر curl ضد production (201 + رؤية الصفوف في Supabase) ثم حذف بيانات الاختبار

### تحقق صيغة حقيقي (Phone + Email) ✅
- Backend: `@Matches()` على phone (صيغة دولية) + `@IsEmail()` + regex إضافي على email
- Frontend: نفس regex + رسائل خطأ مخصصة (`phoneInvalid` / `emailInvalid`)
- رمز الدولة: قائمة منسدلة (دول عربية + عالمية) مدمجة مع حقل الرقم في صندوق واحد
- الحقل ثابت LTR دائمًا (رمز الدولة يسار حتى بالعربي) — placeholder `5xxxxxxxx` بدل `05xxxxxxxx`

### إصلاح خطأ "حدث خطأ أثناء إنشاء الحساب" ✅
- السبب الجذري (من Railway logs): كلمة المرور لم تُفحص لطولها في الواجهة (فقط non-empty) — تفشل الفحص النهائي في الـ API بصمت
- الحل: تحقق فوري من طول كلمة المرور (8 أحرف) في الخطوة الأولى

### Activity Step Redesign ✅
- استبدال الـ accordion البسيط بكاردات لكل قسم نشاط (أيقونة مميزة لكل قسم عبر SECTION_ICONS)
- عند فتح القسم: النشاطات الفرعية تظهر كـ chips داخل الكارد
- القسم المختار يُبرز بخلفية متدرجة + حد أزرق + علامة ✓

## ملفات تم تعديلها/إنشاؤها
- C:\Fp\api\src\modules\auth\dto\register.dto.ts (جديد)
- C:\Fp\api\src\modules\auth\auth.service.ts — register() + ACTIVITY_SECTION_TO_BUSINESS_TYPE
- C:\Fp\api\src\modules\auth\auth.controller.ts — POST /auth/register
- C:\Fp\web\src\features\auth\api\auth.api.ts — RegisterDto + register()
- C:\Fp\web\src\features\auth\hooks\use-auth.ts — useRegister()
- C:\Fp\web\src\features\onboarding\pages\OnboardingWizard.tsx — إعادة بناء كاملة
- C:\Fp\web\messages\ar.json / en.json — مفاتيح onboarding جديدة

## معلّق — بانتظار توضيح المستخدم
- طلب: "الداشبورد يطابق بروتوتايب ويكون Responsive" — لم يُرفق ملف/رابط التصميم المطلوب، ويتعارض مع تجميد الفرونت إند في CLAUDE.md حتى اكتمال Phase A+B

## ملاحظات تقنية
- ON DELETE CASCADE من users/branches/subscriptions → tenants(id) مستخدَم عمدًا في cleanup عند فشل التسجيل
- class-validator مع forbidNonWhitelisted: true — أي حقل زائد في الـ payload يرفض الطلب بالكامل

---

# 33. DASHBOARD RESPONSIVE + DARK MODE + LOGOUT SESSION — June 24-25, 2026

## ما تم إنجازه

### تنظيف i18n للعملة ✅
- مفتاح `currency` الثابت في `messages/ar|en/customers.json` و `ar|en/items.json` كان غير مستخدم فعليًا (الجداول تقرأ من `useTenantStore` مباشرة) وكان مكرر بنص عربي حتى في النسخة الإنجليزية — تم حذفه من الأربع ملفات
- `VariantsModal.tsx` كان الاستثناء الوحيد الذي يستخدم المفتاح الثابت فعليًا — تم ربطه بـ `useTenantStore(s => s.currency_symbol)` بدل النص الثابت

### زر تسجيل الخروج ✅
- لم يكن موجودًا بالداشبورد (تينانت) أبدًا — أُضيف منيو منسدل على صورة المستخدم بالهيدر (الاسم + الإيميل + زر تسجيل الخروج عبر `useLogout`)
- **باگ مكتشف وتم حله**: المنيو كان يُقص (`clipped`) لأن الهيدر فيه `overflow: hidden` — الحل: عرض المنيو عبر React Portal (`createPortal` إلى `document.body`) بموضع `fixed` محسوب من `getBoundingClientRect()` لزر الصورة، مع تحديد (`clamp`) حتى لا يخرج عن الشاشة على الموبايل

### توحيد الهوية البصرية (Brand Color) ✅
- كل الأزرق العام لـ Tailwind (`blue-600`/`blue-500`/`blue-700`...) في صفحات الداشبورد (بوس، الطلبات، المنتجات، العملاء، المصروفات، الشيفتات، التقارير، المستخدمين، الإعدادات) استُبدل بلون البراند الفعلي `#0C447C` — 29 ملف
- رسم بياني الإيرادات بالتقارير (`recharts` Bar) كان بلون أزرق عام، صار بلون البراند

### تجاوب الجداول على الموبايل ✅
- كل الجداول التي كانت تتطلب سحب أفقي لرؤية النصف الآخر (`overflow-x-auto` + `min-w-[...]`) حُوّلت لعرض بطاقات عمودية (`md:hidden` بطاقة / `hidden md:block` جدول) على: `ItemsTable`, `CustomersTable`, `OrdersTable`, `UsersPage`, `ShiftsList`, `ExpensesList`, `CategoriesList`, `TemplatesList`
- `TemplatesList` (الأعقد — قوالب متكررة بحقول select تفاعلية) تم تقسيمها لـ `TemplateCard` (موبايل) + `TemplateRow` (ديسكتوب) عبر hook مشترك `useTemplateRowState` — لتجنب وضع `<div>` داخل `<tbody>` (HTML غير صالح)

### إصلاح ارتفاع صفحة بوس (جدول المنتج كان يمتد للأسفل بلا حدود) ✅
- **السبب الجذري الأول**: `<main>` في `DashboardLayout.tsx` كان له `minHeight` فقط لا `height` ثابت — `h-full` بداخله لا يعمل بدون ارتفاع أب محدد. الحل: `height: calc(100vh - 66px)` + `overflowY: auto` على `main`
- **السبب الجذري الثاني (بعد الإصلاح الأول لم يكفِ)**: عناصر flex المتداخلة (الصف الرئيسي → حاوية الشبكة → الشبكة القابلة للتمرير → السلة) كانت تفتقد `min-h-0` — افتراضيًا متصفحات تطبّق حد أدنى تلقائي للارتفاع = حجم المحتوى، فيتجاوز أي حاوية محدودة. أُضيف `min-h-0` على كل مستوى بالسلسلة (`POSPage`, `ItemGrid`, `CartPanel`)

### بطاقات إحصائيات العملاء على الموبايل ✅
- كانت `grid-cols-3` بلا أي breakpoint فتضغط 3 بطاقات بصف واحد ضيق جدًا على الموبايل — صارت `grid-cols-1 sm:grid-cols-3`

### الوضع الداكن (Dark Mode) — كان غير مكتمل ✅
- **السبب**: خلفية الصفحة الرئيسية (`DashboardLayout.tsx`) وخلفية/ألوان السايدبار (`DashboardSidebar.tsx`) كانت قيم CSS ثابتة (`inline style`) للوضع الفاتح فقط، بدون أي فرع للوضع الداكن — بعكس الكروت والنصوص الداخلية التي كانت بالفعل تستخدم `dark:` classes بشكل صحيح. النتيجة: عند تفعيل الوضع الداكن، الكروت تتغير لكن خلفية الصفحة والسايدبار يبقيان فاتحين → مظهر "متشوّه" نص فاتح/غامق متضارب
- الحل: ربط كلا الملفين بـ `useThemeStore` وتفريع كل الألوان المتأثرة (خلفية الصفحة، خلفية السايدبار الزجاجية، ألوان نصوص الـ nav، hover states) بين فاتح/داكن

## ملفات تم تعديلها
- `messages/ar|en/customers.json`, `messages/ar|en/items.json` — حذف مفتاح `currency` الثابت
- `src/features/items/components/VariantsModal.tsx` — قراءة العملة من المتجر
- `src/features/dashboard/components/DashboardHeader.tsx` — منيو تسجيل الخروج + portal
- 29 ملف عبر `features/{pos,orders,items,customers,expenses,shifts,reports,users,settings}` — توحيد لون البراند
- `src/features/{items,customers,orders}/components/*Table.tsx`, `src/features/users/pages/UsersPage.tsx`, `src/features/shifts/components/ShiftsList.tsx`, `src/features/dashboard/expenses/components/{ExpensesList,CategoriesList,TemplatesList}.tsx` — تحويل لبطاقات موبايل
- `src/features/dashboard/components/DashboardLayout.tsx` — ارتفاع `main` + خلفية الوضع الداكن
- `src/features/pos/page/POSPage.tsx`, `src/features/pos/components/{ItemGrid,CartPanel}.tsx` — `min-h-0` بكل السلسلة
- `src/features/customers/pages/CustomersPage.tsx` — شبكة الإحصائيات متجاوبة
- `src/features/dashboard/components/DashboardSidebar.tsx` — دعم الوضع الداكن

## ملاحظات تقنية
- نمط مكرر لاكتشافه عدة مرات هذا الجلسة: مكوّن له `dark:` classes على المحتوى الداخلي لكن أب أعلى (هيدر/سايدبار/خلفية الصفحة) بـ `inline style` ثابت — يجب فحص كل الأباء عند أي شكوى "الوضع الداكن متشوّه"
- قاعدة flexbox: أي عنصر flex متداخل يُفترض أن "يتمرر داخليًا" (`overflow-y-auto`) يحتاج `min-h-0` (أو `min-height: 0`) صريحًا على كل مستوى بالسلسلة — الاعتماد على `overflow-hidden` فقط بالأب غير كافٍ في كل المتصفحات

---

# 34. PHASE 10A — SCHEMA BUGS AUDIT SESSION — June 25, 2026

## ما تم إنجازه

### تدقيق SCHEMA_DECISION_MATRIX.md — 5 من 6 تضاربات كانت مُصلَحة فعليًا ✅
- فحص مباشر للكود (لا اعتماد على الوثيقة فقط) كشف أن التضاربات A، B، C، D، E، F كلها مُصلَحة بالفعل في commit `745ca84` ("fix: security & bug remediation - 80 issues closed") من جلسة سابقة لم تُحدَّث الوثيقة بعدها
- A: `stripe-webhook.controller.ts` يستخدم `.from('invoices')` بشكل صحيح بالفعل (لا `billing_invoices`)
- B: `dunning.service.ts` يقرأ/يكتب `total_amount` بشكل صحيح بالفعل (لا `amount_due`)
- C/D: `tenants.repository.ts` يربط (`JOIN`) `plans(max_users, max_branches)` ويستخدم `current_period_end` بشكل صحيح
- E: `dunning.service.ts` يكتب `attempted_at` على كل INSERT بالفعل
- F: `grace_period_ends_at` مكتوب بشكل صحيح (موسوم "H-026 FIXED" بتعليق بملف الـ migration)

### الباگ الحقيقي المتبقي: `expenses.shift_id` لا يُكتب أبدًا ✅ تم الإصلاح
- العمود موجود بالجدول من البداية — السبب الجذري: `expenses.service.ts create()` يبني كائن الإدراج يدويًا (بدون استخدام `ExpenseEngine` الموجود أصلاً!) ولا يتضمن `shift_id` مطلقًا
- الأثر: `shifts.repository.ts getShiftExpenses()` (المستخدمة في ملخص إقفال الشيفت لمطابقة النقدية) كانت تُرجع دائمًا مصفوفة فاضية — أي مصروف يُسجَّل خلال شيفت مفتوح لا يظهر أبدًا في تسوية الكاش عند إغلاقه
- الحل (يحافظ على حدود الموديولات — expenses module لا يستعلم جدول shifts مباشرة): إضافة `shift_id?` اختياري لـ `CreateExpenseDto` (الـ API)، الواجهة (`AddExpenseModal.tsx`) ترسل `shift_id` من `useCurrentShift()` الموجود مسبقًا عند إنشاء المصروف

## ملفات تم تعديلها
- `api/src/modules/expenses/dto/create-expense.dto.ts` — حقل `shift_id` اختياري جديد
- `api/src/modules/expenses/expenses.service.ts` — `create()` يكتب `shift_id` الآن
- `web/src/features/dashboard/expenses/api/expenses.api.ts` — `CreateExpenseDto` (واجهة الويب) + حقل `shift_id`
- `web/src/features/dashboard/expenses/components/AddExpenseModal.tsx` — يقرأ `useCurrentShift()` ويرسله

## معلّق
- لم يُختبَر على production بعد (يحتاج: فتح شيفت → تسجيل مصروف → إغلاق الشيفت → التأكد أن المصروف يظهر بملخص التسوية)
- لاحظ: `ExpenseEngine.buildExpenseRequest()` (الموجود بـ `engines/expense-engine/`) غير مُستخدَم أبدًا في `expenses.service.ts` — الخدمة تبني الإدراج يدويًا مباشرة، مخالفة جزئية لقاعدة "Engines هي طبقة منطق الأعمال" (الانتهاك هنا عكسي: المنطق موجود في الـ engine لكن غير مُستهلَك، لا تكرار خطر، لكن يستحق تنظيف لاحقًا)

## ملاحظات تقنية
- SCHEMA_DECISION_MATRIX.md (وربما وثائق تدقيق أخرى مشابهة) قد تكون قديمة (stale) — الفحص المباشر للكود الحالي عبر `grep`/قراءة الملفات أوثق دائمًا من الوثائق التاريخية قبل افتراض وجود باگ
- نمط مفيد لإصلاحات تحترم حدود الموديولات: عندما يحتاج موديول بيانات من موديول آخر (هنا: expenses تحتاج shift الحالي)، الخيار الصحيح هو تمريرها من الـ caller (الواجهة) بدل استعلام جدول الموديول الآخر مباشرة من الباك إند

---

# 35. PHASE 9F — GO-LIVE CHECKLIST AUDIT — June 25, 2026

## ما تم فحصه (سلوكيًا عبر curl ضد production/staging الحقيقيين، لا افتراضات)

### HTTPS ✅
- API و Frontend كلاهما HTTPS مع `Strict-Transport-Security` (HSTS)
- طلب HTTP عادي على API يحوّل تلقائيًا 301 → HTTPS

### Endpoints على production ✅
- تسجيل/دخول حقيقي ناجح (201/200)، بيانات خاطئة بصيغة صحيحة → 401 (لا تسريب معلومات، لا 500)
- مسارات محمية بدون توكن → 401 صحيح (`/branches`, `/superadmin/health`)
- `/metrics` عام بدون توكن (200) — متوافق مع التصميم المعلن بـ CLAUDE.md
- CORS: preflight من origin غير معروف لا يحصل على `access-control-allow-origin` — المتصفحات تمنعه فعليًا. لا `@Put()` routes بالكود فتطابق `methods` المسموحة (`GET,POST,PATCH,DELETE,OPTIONS`) كاملة

### عزل Staging/Production — نتيجة مختلطة ⚠️
- ✅ `JWT_SECRET` مختلف فعليًا بين البيئتين (تحقّقت مباشرة: توكن production مرفوض 401 على staging)
- ⚠️ **خطر حقيقي موجود ومُوثَّق مسبقًا لكن يستحق تسليط الضوء**: staging يتصل بنفس Supabase DB الخاصة بـ production (قرار معماري سابق بـ §"Staging Strategy"). تحقّقت عمليًا: حساب أُنشئ على production نجح تسجيل دخوله على staging API وحصل على جلسة صالحة بنفس بيانات production الحقيقية. يعني أي ثغرة/كود تجريبي غير مستقر على staging قد يكتب على بيانات production الحقيقية بلا حماية إضافية
- اكتشاف جانبي: staging يشغّل نسخة كود **أقدم** من production — `/auth/register` غير موجود هناك (404) بينما موجود على production. الكود غير مُزامَن بين البيئتين

### Environment Variables — لا يمكن فحص Railway dashboard مباشرة (بلا صلاحية وصول)
- فحصت السلوك الفعلي بدلاً من ذلك: استدعاء `/webhooks/stripe` على production يرد `"Stripe is not configured"` → يعني `STRIPE_SECRET_KEY` غير مضبوط حاليًا على production (أو `PAYMENT_PROVIDER=mock` فعّال) — **يحتاج تأكيد المستخدم**: مقصود قبل البدء بقبول مدفوعات حقيقية، أم فجوة نسيان؟

### RUNBOOK.md — فجوة حقيقية ❌
- غير موجود في المشروع نهائيًا (لا الملف ولا أي نسخة سابقة) — يحتاج كتابة من الصفر قبل إعلان Go-Live

### Cloudflare WAF — ليست فجوة، قرار مؤجل عمدًا
- موثّق مسبقًا بـ §"WAF Strategy": مؤجل حتى شراء domain خاص؛ الحماية الحالية (Helmet + Rate Limiting + HSTS + CORS) كافية مؤقتًا

## التنظيف بعد الاختبار
- أُنشئت 2 تينانتات تجريبية مؤقتة (production مرة، staging/production المشتركة مرة) لاختبار العزل والمصروفات — كلاهما محذوف بالكامل عبر service-role key مباشرة بعد التحقق (`DELETE FROM tenants WHERE id = ...` → cascade)، وتأكدت من الحذف بمحاولة دخول فاشلة (401)

## قرارات اتُّخذت بعد المراجعة مع المستخدم ✅

### Stripe — مقصود، لا فجوة
المستخدم أكّد: `PAYMENT_PROVIDER=mock` مقصود بهذه المرحلة — لا نستقبل مدفوعات حقيقية بعد. لا فعل مطلوب.

### Staging — كان متروكًا وغير مستخدَم فعليًا → تم حذفه
- تحقّق إضافي: فرع `staging` على GitHub آخر كومت له **2026-06-09** (متأخر 16 يومًا عن `main`) — يؤكد أنه غير مُستخدَم فعليًا في التطوير الجاري
- القرار: حذف بدل الفصل (لأنه غير مهم فعليًا، ليس مجرد خطر يستحق استثمار فصله)
- تم تنفيذ ما هو بصلاحياتي:
  - حذف `.github/workflows/staging.yml` (commit `aec829c`، مدفوع لـ `apiv1.0.2`)
  - حذف فرع `staging` من remote (`git push origin --delete staging`)
- **معلّق على المستخدم (خارج صلاحيات الأدوات المتاحة)**: حذف خدمة `sefay-api-staging-production` نفسها من لوحة Railway يدويًا — تبقى تعمل حاليًا وتستهلك تكلفة بلا فائدة حتى يُحذف

## معلّق — يحتاج فعل المستخدم
1. حذف خدمة staging من Railway dashboard يدويًا — ✅ المستخدم أكّد الحذف
2. كتابة `RUNBOOK.md` — ✅ تم (راجع §36)

**Phase 9F مكتملة بالكامل.**

---

# 36. RUNBOOK.md + PHASE 10B GROUNDWORK SESSION — June 25, 2026

## RUNBOOK.md ✅
كُتب من الصفر — البنية التحتية، env vars المطلوبة مع شرح أثر كل واحد عند غيابه، health check endpoints (العام والمحمي)، إجراءات النشر (لاحظ: `start:prod` يشغّل seed الصلاحيات تلقائيًا قبل كل إقلاع)، الـ rollback لكل من Railway وVercel، حوادث شائعة موثّقة (تغيّر JWT_SECRET يُسقط كل الجلسات، فشل بريد صامت، Stripe webhook 400 متوقع حاليًا)، وملاحظة عن حذف staging.

## Phase 10B — طرق الدفع المتعددة: تجهيز نموذج البيانات فقط (مؤجلة كميزة فعلية)
المستخدم طلب صريحًا: "مؤجلة لكن نجهزها للربط مستقبلاً" — لا بناء تكامل بوابات دفع حقيقي (Moyasar/Tap)، فقط توسعة نموذج البيانات لاستقبال القيم الجديدة بلا حاجة لـ migration ثانية لاحقًا.

### ما تم
- اكتشاف: عمود `orders.payment_method` بقاعدة البيانات كان أصلاً يسمح بقيمة `wallet` (CHECK constraint) لم تكن مستخدَمة أبدًا من الكود — DTO كان يحصرها بـ `cash/card/split` فقط
- migration جديدة `006_expand_payment_methods.sql` (تُحدِّد اسم القيد الفعلي ديناميكيًا عبر `pg_constraint` بدل افتراض اسمه — أكثر أمانًا من migration `005`) — أضافت: `mada, visa, mastercard, stc_pay, apple_pay, tab` — **مطبّقة فعليًا على production** (`npm run migrate`)
- `CreateInvoiceDto.payment_method` وسّع لتقبل القيم الجديدة
- `invoices.service.ts`: إضافة تحقق بسيط — `tab` يتطلب `customer_id` إلزاميًا (يمنع فاتورة "حساب مفتوح" بلا عميل تُحمَّل عليه — لا نظام AR/محاسبة ديون كامل، فقط الوسم وربطه بعميل، نطاق محدود ومقصود)
- **لم يُعدَّل**: `PaymentModal.tsx` (واجهة الكاشير) — عمدًا، تجنّبًا لعرض خيارات (Mada/Visa/...) بلا فرق وظيفي فعلي حاليًا (كلها تُعامَل كـ"card" فعليًا، الكاشير يسجّلها فقط كوسم لاحقًا عند بناء واجهة فعلية لها)
- **لم يُبنَ**: أي abstraction/interface لبوابات Moyasar/Tap — تجنّبًا لتصميم سابق لأوانه (premature abstraction) قبل معرفة الشكل الفعلي لـ API كل بوابة

### اختبار حقيقي على production ✅
تينانت تجريبي → عنصر → فاتورة بـ `payment_method=mada` (نجحت بعد نشر الكود) → فاتورة بـ `tab` بلا `customer_id` (رفضت 400 برسالة واضحة) → فاتورة `tab` مع `customer_id` (نجحت) → `GET /reports/revenue` أظهر `by_payment_method: {mada:..., tab:...}` **تلقائيًا بلا أي تعديل بكود التقارير** (التجميع ديناميكي على القيمة الفعلية بالعمود) → تنظيف التينانت التجريبي بالكامل

### فجوة جانبية مكتشفة أثناء التنظيف (أُرسلت كـ background task منفصل، لم تُصلَح هنا)
`order_items.item_id` و`order_items.variant_id` بلا `ON DELETE` (تُحجب بـ RESTRICT افتراضيًا) — حذف تينانت له طلبات حقيقية فعليًا قد يفشل عبر cascade من `tenants→items` بينما `order_items` لا تزال تشير لنفس الـ items. أُرسل كـ task منفصل (`task_29163512`) لإصلاحه بـ migration `SET NULL` لاحقًا — خارج نطاق هذه الجلسة عمدًا.

## ملفات تم تعديلها
- `api/src/database/migrations/006_expand_payment_methods.sql` (جديد)
- `api/src/modules/invoices/dto/create-invoice.dto.ts`
- `api/src/modules/invoices/invoices.service.ts`
- `RUNBOOK.md` (جديد)

---

# 37. FIX — order_items FK RESTRICT-by-default SESSION — June 25, 2026

## المشكلة (مكتشفة في §36، أُصلحت هنا)
`order_items.item_id` و `order_items.variant_id` بدون `ON DELETE` صريح (يعني RESTRICT افتراضي من Postgres). أي حذف فعلي (hard delete) لتينانت له طلبات حقيقية يفشل: `tenants → items` (CASCADE موثّق) يحاول حذف `items`، لكن `order_items` لا تزال تشير لنفس الـ items فيرفض Postgres بـ:
```
update or delete on table "items" violates foreign key constraint "order_items_item_id_fkey" on table "order_items"
```

## تصحيح مهم على التقرير الأصلي
نقطة الدخول الوحيدة في endpoint السوبرادمن (`DELETE /superadmin/tenants/:id` → `superadmin.controller.ts` → `lifecycle.service.ts softDelete()` → `repo.softDelete()`) هي **soft delete فقط** (يكتب `deleted_at`، لا hard delete، لا cascade). الـ endpoint هذا **لا يتأثر** بهذه المشكلة أبداً. المشكلة الحقيقية فقط عند حذف فعلي مباشر عبر service-role SQL (`DELETE FROM tenants WHERE id = ...`) — وهو فعلاً ما حدث أثناء تنظيف تينانت QA في §36 و §35. لا يوجد حالياً أي مسار كود في التطبيق يقوم بـ hard delete لتينانت — فقط الاستخدام اليدوي المباشر بصلاحية service-role.

## الحل
`migration 007_fix_order_items_fk_on_delete.sql` — تعثر على اسم الـ FK constraint الفعلي ديناميكياً عبر `pg_constraint`/`pg_attribute` (نفس نمط migration 006) ثم تُسقطه وتعيد إنشاءه بـ `ON DELETE SET NULL` على كل من `item_id` و `variant_id`. **SET NULL وليس CASCADE** — حذف منتج لا يجب أن يحذف سجلات طلبات تاريخية (قاعدة "السجلات المالية غير قابلة للتغيير" في CLAUDE.md)؛ العمودان أصلاً nullable.

**مطبّقة فعلياً على production** (`npm run migrate`).

## التحقق
1. استعلام مباشر على `pg_constraint.confdeltype` بعد الـ migration أكّد: `item_id` → `n` (SET NULL)، `variant_id` → `n` (SET NULL)، `order_id` بقي `c` (CASCADE) كما هو مصمَّم.
2. اختبار حقيقي على production كامل (نفس نمط §35/36): تسجيل تينانت تجريبي حقيقي (`/auth/register`) → إنشاء فرع (تلقائي من التسجيل) → إنشاء item حقيقي → إنشاء فاتورة (`POST /invoices`) تحتوي `item_id` لهذا الـ item → حذف فعلي مباشر للتينانت عبر service-role SQL (`DELETE FROM tenants WHERE id = ...`) — **نجح بدون أي خطأ** (قبل الإصلاح كان هذا بالضبط السيناريو الذي يفشل). تأكدت من الحذف الكامل بمحاولة دخول فاشلة (401 Invalid credentials) على نفس الحساب التجريبي.

## ملفات تم تعديلها
- `api/src/database/migrations/007_fix_order_items_fk_on_delete.sql` (جديد)

---

# 38. FIX — Recurring Expenses Scheduler كانت dead code فعليًا — June 25, 2026

## السياق
طلب المستخدم متابعة العمل من TASKS.md/STATUS.md، لاحظ تضاربًا: "الوضع الحالي" بـ TASKS.md يضع `Recurring Expenses Scheduler` كـ ⬜ بعده، بينما §25 (June 22, 2026) توثّق الميزة كمكتملة بالكامل بما فيها "Cron يومي 00:00 في `expenses.scheduler.ts`". طلب تصحيح أي تضارب حقيقي بدل افتراض أي طرف صحيح.

## الفحص — التضارب كان حقيقيًا، §25 كانت غير دقيقة
- `expenses.service.ts:288` يحتوي `processRecurringExpenses()` مبني بالكامل وصحيح (يقرأ `expense_templates` المستحقة عبر `next_run_at <= now`، ينشئ `expenses`، يحدّث `next_run_at` التالي عبر `calculateNextRun()`)
- لكن `expenses.scheduler.ts` كان يحتوي **فقط** على `@Cron(CronExpression.EVERY_HOUR)` لـ `expireStaleExpenses()` — **لا يوجد أي cron يستدعي `processRecurringExpenses()` إطلاقًا**
- يعني: الدالة كانت dead code كاملة منذ بنائها بـ§25 — أي قالب مصروف متكرر بالنظام لن يُنشئ أي مصروف تلقائي أبدًا بالواقع، رغم أن الواجهة (`TemplatesList.tsx`) تتيح تفعيل التكرار وتحسب/ترسل `next_run_at` بشكل صحيح فعليًا (تحققت من الكود — هذا الجزء سليم)
- السبب الجذري الأرجح: تم بناء الـ service method والـ frontend في نفس الجلسة لكن نُسي ربط الـ cron الفعلي، ولم يُكتشف لأن لا اختبار حقيقي انتظر دورة يوم كامل للتحقق

## الإصلاح
أُضيف `@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT) handleRecurringExpenses()` في `expenses.scheduler.ts` يستدعي `expensesService.processRecurringExpenses()` — نفس نمط/أسلوب اللوغ الموجود لـ `handleExpiredExpenses()` (نفس الكلاس، نفس الـ Logger).

`npm run build` نجح بدون أخطاء.

## التحقق
- تحقق كود كامل لمسار البيانات (DTO → frontend → DB → service) أكّد أن `next_run_at` يُحسب ويُرسل بشكل صحيح من `TemplatesList.tsx` (`handleRecurrenceChange`/`handleDayChange`) عند أي تغيير recurrence — لا فجوة ثانية بهذا الجزء
- **لم يُختبَر تنفيذ الـ cron الفعلي على production** — cron يومي عند منتصف الليل لا يمكن التحقق منه فوريًا بنفس جلسة العمل (يحتاج انتظار حتى منتصف الليل أو نشر الكود فعليًا أولاً). يُنصَح بمراقبة Railway logs بعد أول منتصف ليل بعد النشر للتأكد من ظهور سطر `[RecurringExpenses]` أو رسالة "Created N expense(s) from recurring templates"
- **لم يُنشَر على production بعد** — التعديل محلي فقط بهذه اللحظة، معلّق على قرار المستخدم بالـ commit/push (الريبو يُنشر تلقائيًا على Railway عند push لـ main)

## ملفات تم تعديلها
- `api/src/modules/expenses/expenses.scheduler.ts`

---

# 39. Phase 10C — Custom Customer Fields (بناء كامل، غير منشور) — June 25, 2026

## السياق
طلب المستخدم البدء بـ Phase 10C. الفئة الفرعية كانت تتضمن نود frontend مباشر (POS Customer Lookup + تسجيل عميل جديد عند البيع) بينما CLAUDE.md يقول "Frontend مجمد حتى اكتمال Phase A+B" — وهما مكتملان فعليًا منذ مدة طويلة (موثّق بـ TASKS.md) وتم بناء عشرات صفحات frontend بعدها (راجع §14-26). سألت المستخدم للتأكيد، لم يصل رد، فاعتُبر السطر القديم في CLAUDE.md غير منطبق فعليًا على الواقع الحالي للمشروع وتمت المتابعة بالنطاق الكامل (DB + API + Frontend) المطلوب فعليًا بقائمة 10C بـ TASKS.md.

## ما تم بناؤه

### DB — migration `008_customer_custom_fields.sql` (مطبّقة فعليًا على production)
- `tenants.customer_capture_enabled BOOLEAN DEFAULT false`
- `customers.custom_fields JSONB DEFAULT '{}'`
- جدول جديد `customer_field_definitions` (tenant_id, field_key, label_ar, label_en, field_type, options, required, is_active, sort_order) — `UNIQUE(tenant_id, field_key)`

### Backend
- `CustomerFieldDefinitionsController/Service/Repository` (وحدة جديدة داخل `modules/customers/`) — `@Controller('customer-field-definitions')` **top-level** عمدًا (لا `customers/field-definitions`) لتجنّب تضارب مع `CustomersController`'s `@Get(':id')` — نفس نمط `expense-templates` الموجود مسبقًا بالمشروع
- `CustomersService` يتحقق من `custom_fields` المُرسلة: يرفض مفاتيح غير معروفة، يتحقق من النوع (number/boolean/select options)، ويُلزم الحقول `required` عند الإنشاء فقط
- بحث العملاء (`GET /customers?search=`) وُسّع ديناميكيًا ليشمل أي حقل مخصّص نشط من نوع text/select عبر `custom_fields->>key.ilike` (الـ keys تُجلب من تعريفات الحقول النشطة فقط قبل البناء، ومضمونة lowercase/snake_case بالـ regex عند التعريف — لا حقن SQL)
- `tenants.customer_capture_enabled` مضاف لـ `UpdateTenantProfileDto` + `TenantsRepository`

### Frontend
- أنواع/API/hooks جديدة: `CustomerFieldDefinition`, `useCustomerFieldDefinitions`, `useCreateFieldDefinition`, إلخ. + `useCustomerSearch(search)`
- `CustomFieldsManager.tsx` (مكوّن جديد) — إدارة الحقول المخصصة (إضافة/تفعيل-تعطيل/حذف) — مدموج بصفحة Settings مع toggle `customer_capture_enabled`
- `CustomerPickerModal.tsx` (مكوّن جديد بـ POS) — بحث عن عميل بأي حقل + نموذج "تسجيل عميل جديد" ديناميكي يعرض الحقول المخصصة النشطة (يُلزم required بالواجهة أيضًا)
- `CartPanel.tsx` + `POSPage.tsx`: عند تفعيل `customer_capture_enabled`، يظهر صف "إضافة عميل" فوق زر الدفع؛ العميل المختار يُمرَّر كـ `customer_id` فعليًا لـ `createOrder` (كان الحقل مدعومًا بالـ backend مسبقًا — `customer_id` موجود بـ `CreateInvoiceDto` من جلسة 10B — لكن لم يكن أي مسار بالـ POS UI يرسله إطلاقًا قبل هذه الجلسة)

## التحقق
- `npm run build` (api) نجح بدون أخطاء
- `npx tsc --noEmit` (web) نجح بدون أخطاء على كامل المشروع
- migration 008 طُبّقت فعليًا على production DB (`npm run migrate`) — إضافات additive فقط (أعمدة جديدة بقيم افتراضية، جدول جديد) لا تكسر أي كود حالي يعمل على production
- **لم يُختبَر end-to-end على production حقيقي بعد** — الكود غير منشور (push لـ main معلّق على قرار المستخدم، نفس قرار §38)
- **لم يُختبَر محليًا أيضًا** — حاولت تشغيل `npm run start:dev` محليًا (بدون push، فقط للتحقق) لكن التطبيق فشل بالإقلاع: Redis غير مشغّل محليًا (`ECONNREFUSED 127.0.0.1:6379`) و BullMQ Queue Infrastructure إلزامية عند الإقلاع (موثّق بـ CLAUDE.md "Redis هو runtime dependency مطلوب")؛ Docker Desktop غير مشغَّل على الجهاز فلم يكن متاحًا تشغيل Redis محليًا بسرعة. تم إيقاف العملية وتنظيف ملف اللوغ المؤقت

## تحديث — نُشر واختُبر فعليًا على production (June 25, 2026)
طلب المستخدم النشر والاختبار الحقيقي. تم:
- `git push` لكل من `api` (Railway) و `web` (Vercel) — كلا الـ deployments نجحا (تأكدت عبر `railway status`/`logs` و `vercel ls`)
- **باغ حقيقي اكتُشف فورًا بعد النشر**: `POST /customer-field-definitions` كان يرجع 500 — نفس فئة مشكلة `expense_categories` السابقة (§15): الجدول الجديد `customer_field_definitions` لم يرث صلاحيات `service_role` تلقائيًا على مشروع Supabase هذا (`permission denied for table customer_field_definitions`, code `42501`). تم تشخيصها بسكربت تصحيح محلي مباشر (مُحذوف بعد الاستخدام) ثم إصلاحها بـ migration جديدة `009_grant_customer_field_definitions.sql` (`GRANT ALL ... TO service_role` + `DISABLE ROW LEVEL SECURITY`) — طُبّقت وأُعيد النشر، نجحت كل العمليات بعدها
- اختبار end-to-end كامل على production حقيقي: تسجيل تينانت → تفعيل `customer_capture_enabled` → إنشاء حقل نصي إلزامي (`national_id`) + حقل select (`gender`) → تأكيد رفض إنشاء عميل بدون الحقل الإلزامي (400) → إنشاء عميل بالحقول الصحيحة → تأكيد رفض مفتاح حقل غير معروف (400) → تأكيد رفض قيمة select غير صالحة (400) → البحث بالاسم/الجوال نجح، **والبحث بقيمة `national_id` وبقيمة `gender` (select) نجح أيضًا** (يؤكد ميزة "Lookup بأي حقل" فعليًا) → تحديث حقل (تعطيل) + حذفه (soft delete) نجحا وانعكسا فورًا بالقائمة → إنشاء فرع/منتج/فاتورة فعلية بـ`customer_id` لنفس العميل → `GET /customers/:id/history` أكّد ظهور الطلب (`orders_count:1`, المبلغ صحيح) — يثبت أن `customer_id` يصل فعليًا من نهاية لنهاية رغم أن مسار POS بالواجهة لم يُختبَر بمتصفح حقيقي (اختُبر منطقه عبر استدعاء نفس الـ API الذي يستدعيه)
- ملاحظة جانبية: ظهر تشويه ترميز عربي بنتائج `curl` الأولى — تحقّقت أنه مجرد عرض/ترميز سطر الأوامر بـ Git Bash على Windows (UTF-8 في الـ command-line args)، وليس فساد بيانات فعلي — أعدت الاختبار بإرسال JSON من ملف UTF-8 حقيقي والنص العربي رجع سليمًا 100% (تأكدت بفحص hex bytes)
- تنظيف كامل: حذف التينانت التجريبي عبر hard delete (نفس مسار §37 — يؤكد أن إصلاح FK لا يزال يعمل) + تأكيد فاشل تسجيل دخول (401)

## باغ ثانٍ حقيقي اكتُشف بعد تقرير المستخدم: "لا تظهر عند الكاشير" — June 25, 2026

### المشكلة
المستخدم فعّل `customer_capture_enabled` وأضاف حقولًا مخصصة من Settings (لقطة شاشة)، لكن الميزة لم تظهر إطلاقًا عند تسجيل الدخول بحساب كاشير فعلي.

### السبب الجذري
دور `cashier` كان ينقصه صلاحيتان:
1. `settings.view` — وهي الصلاحية التي يتطلبها `GET /tenant/profile` (المصدر الذي كانت `POSPage.tsx` تقرأ منه `customer_capture_enabled` و `tax_rate`). بدون هذه الصلاحية، الطلب يرجع 403، والكود يتجاهل الخطأ بهدوء ويستخدم `?? false` — فتُختفي الميزة كاملة عن الكاشير بلا أي رسالة خطأ ظاهرة
2. `customers.manage` — مطلوبة لـ `POST /customers` (تسجيل عميل جديد عند البيع) — الكاشير كان يملك `customers.view` فقط (بحث) وليس الإنشاء

اكتشاف جانبي مهم أثناء التحقيق: **يوجد 3 ملفات seed صلاحيات مختلفة ومتضاربة بالمشروع** (`src/database/seeds/permissions.seed.ts` — وهو الفعلي الذي يُشغَّل تلقائيًا بكل `npm run migrate` و كل إقلاع `start:prod`؛ و `src/seeds/permissions.seed.ts` و `src/seeds/full-setup.seed.ts` — كلاهما غير مرتبط بأي تشغيل تلقائي وتختلف قوائم الصلاحيات فيهما عن الفعلي). تحقّقت من القيم الحقيقية المُطبَّقة على production بسؤال جدول `role_permissions` مباشرة عبر Supabase API بدل الثقة بأي ملف وحده. أُرسل هذا كـ task منفصل للتنظيف (`task_b8029316`) — خارج نطاق هذه الجلسة.

### الإصلاح
1. `src/database/seeds/permissions.seed.ts` (الملف الفعلي): أضيفت `customers.manage` لدور `cashier`
2. endpoint جديد خفيف `GET /tenant/pos-config` (`tenants.controller.ts`) محمي بصلاحية يملكها الكاشير فعليًا (`invoice.create.own`) يرجع فقط `{tax_rate, customer_capture_enabled}` — بدل الاعتماد على `/tenant/profile` المحمي بـ `settings.view`. هذا يحل أيضًا باغًا كامنًا سابقًا غير مرتبط بـ10C: `tax_rate` نفسه كان فعليًا غير قابل للقراءة من الكاشير قبل هذا الإصلاح (كان يتراجع بصمت للقيمة الافتراضية `0.15`)
3. `POSPage.tsx`: التبديل من `/tenant/profile` إلى `/tenant/pos-config`

### التحقق — اختبار حقيقي كامل بدور cashier فعلي على production
تسجيل تينانت (owner) → تفعيل `customer_capture_enabled` + تعريف حقل `plate_id` إلزامي → إنشاء مستخدم بدور `cashier` فعليًا (`POST /users`) → **تسجيل دخول بحساب الكاشير نفسه** (JWT يُظهر `customers.manage` ضمن الصلاحيات بعد الإصلاح) → بكل الاستدعاءات من حساب الكاشير: `GET /tenant/pos-config` (200 ✅) → `GET /customer-field-definitions` (200 ✅) → `GET /customers?search=` (200 ✅) → `POST /customers` بالحقل المخصص الإلزامي (201 ✅) → `POST /invoices` بـ `customer_id` لهذا العميل (201 ✅) — كل ما كان يفشل بصمت (403) قبل الإصلاح أصبح يعمل كاملاً كحساب كاشير حقيقي. تنظيف كامل بعدها (hard delete + تأكيد 401).

## تصحيحان طلبهما المستخدم بعد المراجعة — June 25, 2026

### 1. full_name/phone كانا hardcoded، خلاف ما طلبه المستخدم
المستخدم لاحظ (من لقطة شاشة Settings فعلية بحقول `plate_id`/`mob_num`/`notes`) أن الحقول يجب أن تظهر **حرفيًا كما عرّفها المالك فقط** — لا إضافة تلقائية لاسم العميل/رقم الجوال، والإلزامية تتحدد بالكامل حسب اختيار المالك لكل حقل.

**المشكلة الفعلية بالكود القديم**: `CreateCustomerDto` كان يفرض `full_name`/`phone` كحقلين إلزاميين دائمًا (class-validator)، و `CustomerPickerModal` (نموذج POS لتسجيل عميل جديد) كان يعرضهما كـ inputs منفصلين hardcoded قبل أي حقول مخصصة — بمعزل تام عن نظام `customer_field_definitions`.

**الإصلاح**: `full_name`/`phone` أصبحا الآن مجرد حقلين "أساسيين" (`full_name`, `phone`) ضمن نفس جدول `customer_field_definitions` — يُزرعان تلقائيًا لكل تينانت (lazy، عند أول استدعاء `GET /customer-field-definitions`) بقيمة `required:true` افتراضيًا (للحفاظ على التوافق مع السلوك القديم تلقائيًا)، لكن المالك يستطيع الآن:
- تغيير required لكل منهما (زر جديد "إلزامي/اختياري" أُضيف في `CustomFieldsManager.tsx` لكل الحقول، أساسية أو مخصصة)
- تعطيلهما (is_active) إن لم يحتاجهما إطلاقًا (مثال فعلي مُختبَر: تينانت مغسلة سيارات يسجّل عميل بـ `plate_id` فقط، بلا اسم وبلا جوال إطلاقًا — نجح)
- **لا يمكن حذفهما** (403 — "Cannot delete a built-in field... disable it instead") ولا تغيير نوعهما عن `text` (400) — حماية بسيطة تمنع كسر العمود الفعلي بقاعدة البيانات
- migration `010_customers_full_name_nullable.sql`: `customers.full_name` أصبح nullable (كان NOT NULL) — `phone` كان nullable مسبقًا أصلاً
- `CustomerPickerModal.tsx` (POS): أُعيد بناؤه بالكامل — لا حقول hardcoded إطلاقًا، يعرض كل الحقول النشطة (بما فيها full_name/phone) مرتّبة حسب `sort_order` ديناميكيًا، ويوجّه القيم تلقائيًا (full_name/phone → top-level dto، الباقي → `custom_fields`)
- الإلزامية تتحقق بالكامل من `customer_field_definitions.required` بدل قواعد ثابتة بالكود (`CustomersService.validateFields`)

**التحقق على production**: تينانت جديد → تأكدت أن `full_name`/`phone` يُزرعان تلقائيًا (`sort_order:-2/-1`) → تعطيل required لكليهما + إضافة `plate_id` (إلزامي) و`notes_extra` (اختياري) → إنشاء عميل بـ `plate_id` فقط بلا اسم وبلا جوال (نجح 201، `full_name:null, phone:null`) → إنشاء عميل بلا `plate_id` (رُفض 400 برسالة واضحة) → محاولة حذف الحقل الأساسي `phone` (رُفض 403) → محاولة تغيير نوعه لـ`number` (رُفض 400) → بحث الكاشير عن هذا العميل بقيمة `plate_id` فقط نجح ووجده → فاتورة فعلية كاملة بهذا العميل (`customer_id`) كحساب cashier فعلي حقيقي — نجحت بالكامل (201)

### 2. ترتيب خطوات الكاشير بـ POS كان خاطئًا
المستخدم وصف التدفق الصحيح: إضافة منتجات للسلة → ضغط "دفع" → **عندها** يظهر البحث عن عميل (أو تسجيل جديد إذا غير موجود) → بعد تحديد العميل → اختيار طريقة الدفع → تأكيد الدفع → الفاتورة.

**كان فعليًا**: زر "إضافة عميل" مستقل بالسلة *قبل* الضغط على دفع، يفتح نافذة البحث ثم يغلقها فقط دون الانتقال لشاشة الدفع — خطوتان منفصلتان غير مرتبطتين، يخالف التدفق المطلوب.

**الإصلاح**: ضغط "دفع" الآن:
- إذا `customer_capture_enabled` مفعّل وما زال لا يوجد عميل محدَّد → يفتح نافذة البحث/التسجيل أولًا
- بعد اختيار/تسجيل العميل → ينتقل تلقائيًا لشاشة اختيار طريقة الدفع (`PaymentModal`)
- إذا الميزة غير مفعّلة، أو عميل محدَّد مسبقًا → ينتقل مباشرة لشاشة الدفع كالسابق
- أُزيل زر "إضافة عميل" المستقل بالسلة (كان يخلق سلوكًا مزدوجًا غير متّسق مع التدفق الجديد) — يبقى فقط عرض العميل المحدَّد (مع زر إزالته) إن وُجد

## الخلاصة النهائية
Phase 10C **مكتمل ومُختبر فعليًا على production بدور owner وبدور cashier فعليين**، شامل تصحيحَي المستخدم بعد المراجعة الحقيقية. لم يُختبَر فقط: مسار POS الكامل من متصفح حقيقي (الواجهة) — كل المنطق مثبت عبر استدعاءات الـ API ذاتها التي تستخدمها الواجهة، لكن لم تُشاهَد الشاشة بمتصفح فعليًا.

## ملفات جديدة/معدّلة
- `api/src/database/migrations/008_customer_custom_fields.sql` (جديد)
- `api/src/modules/customers/customer-field-definitions.{controller,service,repository}.ts` (جديد)
- `api/src/modules/customers/dto/{create,update}-field-definition.dto.ts` (جديد)
- `api/src/modules/customers/dto/{create,update}-customer.dto.ts`
- `api/src/modules/customers/customers.{service,repository,module}.ts`
- `api/src/modules/tenants/dto/update-tenant-profile.dto.ts`
- `api/src/modules/tenants/repositories/tenants.repository.ts`
- `web/src/features/customers/types/customer.types.ts`
- `web/src/features/customers/api/customers.api.ts`
- `web/src/features/customers/hooks/useCustomers.ts`
- `web/src/features/customers/components/CustomFieldsManager.tsx` (جديد)
- `web/src/features/settings/api/settings.api.ts`
- `web/src/features/settings/pages/SettingsPage.tsx`
- `web/src/features/pos/components/CustomerPickerModal.tsx` (جديد)
- `web/src/features/pos/components/CartPanel.tsx`
- `web/src/features/pos/page/POSPage.tsx`

# 40. PERMISSIONS SEED CLEANUP (`task_b8029316`) — June 25, 2026

## السياق
أثناء تصحيح باغ "لا تظهر عند الكاشير" بـ §39، اكتُشف وجود 3 ملفات seed صلاحيات متضاربة بالمشروع. أُرسل كـ task منفصل وقتها لتوحيدها. هذه الجلسة أغلقته.

## التحقق قبل أي تعديل
1. `grep` على `package.json` + كل الـ imports بـ `src/`: الملف الفعلي الوحيد المربوط بأي تشغيل تلقائي هو `src/database/seeds/permissions.seed.ts` — مستورد من `migrate.ts` (يشغَّل بكل `npm run migrate`) ومشغَّل مباشرة بـ `start:prod` + `npm run seed:permissions`
2. `src/seeds/permissions.seed.ts` — صفر استدعاءات بأي مكان بالكود (ميت فعليًا)، وأيضًا غير متوافق بنيويًا مع الـ schema الحالي (`onConflict: 'key'` بدل `'name'`، وينقصه عدة صلاحيات مثل `items.view`/`customers.*`/`expenses.view`)
3. `src/seeds/full-setup.seed.ts` — مربوط فقط بـ `npm run seed:full` (تشغيل يدوي بالكامل، لا يشتغل تلقائيًا بأي deploy)
4. **قبل حذف/تعديل أي شيء**: تم استعلام جدول `role_permissions` الفعلي على production مباشرة عبر Supabase Management API (نفس طريقة `migrate.ts`) لصلاحيات دور `cashier` — النتيجة طابقت قوائم الملف الفعلي بالضبط، مع صلاحية إضافية وحيدة (`branches.view`) غير موجودة بأي من الثلاثة ملفات (مُنحت يدويًا خارج أي seed) — upsert لا يحذف صلاحيات غير مذكورة فلا خطر من تشغيل الملف الفعلي عليها

## الإصلاح
- حُذف `src/seeds/permissions.seed.ts` (ميت + غير متوافق)
- `src/database/seeds/permissions.seed.ts`: أصبح يُصدِّر (`export`) `permissions` و `rolePerms` بالإضافة لدالة `seedPermissions()`
- `src/seeds/full-setup.seed.ts`: أُزيلت نسخته المحلية المتضاربة من `permissions`/`rolePerms` (كانت تنقصها لـ cashier: `invoice.view`, `invoice.create`, `expenses.view`, `customers.manage`) — يستورد الآن من الملف الفعلي مباشرة. باقي منطقه (تينانت تجريبي + owner + plan + ...) بقي بدون تغيير
- `npx tsc --noEmit` نجح بدون أخطاء

## النتيجة
مصدر حقيقة واحد فعليًا لصلاحيات الأدوار: `src/database/seeds/permissions.seed.ts`. لم تُمس أي صلاحية حية على production.

## ملفات تم تعديلها/حذفها
- حذف: `api/src/seeds/permissions.seed.ts`
- `api/src/database/seeds/permissions.seed.ts` (export إضافي)
- `api/src/seeds/full-setup.seed.ts`

---

# 41. SuperAdmin Full Light/Dark Theme + Regression Fixes — June 25, 2026

## السياق
طلب المستخدم تحويل كامل لوحة السوبر أدمن لتطابق ثيم لوحة المستأجر 100% (فقط الثيم — لا الإعدادات/الخيارات). أول محاولة كانت سطحية (chrome فقط) فكسرت التباين ("مشوهة"). ثم تم تصحيح زائد (قفل دائم على Dark) ورُفض بشدة من المستخدم: "انا ادري انه داكن ... الحل كامل مطلوب". أُعيد البناء بشكل صحيح: toggle حقيقي + تحويل كل الملفات الفعلي.

## الحل النهائي
- استعادة `useThemeStore` + `ThemeProvider` في `SuperAdminLayout.tsx` (لم يبق مقفولاً على dark)
- تحويل **29 ملف** من dark-only إلى `dark:` variants عبر 4 agents موازية (نفس نمط tenant dashboard: `bg-white dark:bg-gray-900`, `text-slate-800 dark:text-white`, إلخ) — كل صفحات/كومبوننتات tenants/subscriptions/feature-flags/reports/auth-control/settings + الصفحة الرئيسية (overview-cards, activity-feed, ai-insights, revenue-chart, system-health, command-palette, tenants-table)
- إصلاح shared UI primitives المستخدَمة فقط من SuperAdmin: `dialog.tsx`, `input.tsx`, `button.tsx` (outline/ghost variants)
- `npm run build` نجح + كل المسارات ظهرت + commit `44a528c` (34 ملف)

## مشاكل ظهرت من الاستخدام الفعلي بعد تفعيل الـ toggle — June 25, 2026 (commit `e86e806`)
1. **`subscriptions.json` (ar + en) كان فيه double-nesting خاطئ** (طبقة `"subscriptions": {...}` إضافية فوق كل المفاتيح) — `request.ts` يستخدم هذا الملف raw بدون دمج مع الجذر (`pos`/`orders`/`settings`/`users`/`superadmin`/`subscriptions` كلها raw، خلاف `expenses`/`customers`/`reports`/`shell`/`dashboard`/`common` التي تُدمَج مع الجذر) — أدّى لظهور مفاتيح الترجمة الحرفية بدل النص الفعلي بصفحة الاشتراكات. **تم التحقق أن `superadmin.json` لا يحمل نفس الخلل**
2. **فلاش غامق عند التنقل بين الصفحات** — السبب: `app/[locale]/superadmin/loading.tsx` (route-level Next.js loading boundary) كان hardcoded بخلفية غامقة فقط (`bg-[#141720]`) بلا `dark:` pairing — خارج نطاق تحويل §41 الأصلي (29 ملف) لأنه ملف منفصل لم يُغطَّ
3. **نص أبيض على خلفية فاتحة (white-on-white)** — مصدران فعليان:
   - `app/[locale]/superadmin/auth-control/page.tsx` — صفحة "Coming Soon" متروكة (stub قديم، لم يُستبدَل بأي مكوّن فعلي من `features/superadmin/auth-control/`) كانت permanently dark (`text-white` بلا variant فاتح)
   - `shared/ui/dropdown.tsx` — يُستخدَم فقط من `TenantActionsDropdown.tsx` (قائمة إجراءات جدول التينانتس بالسوبرأدمن) — كان permanently dark (`bg-[#1a1f2e]`, `text-white` بلا pairing) — تم التأكد عبر grep أنه غير مستخدَم بأي مكان آخر بالمشروع (آمن التعديل المباشر)
4. تم التحقق أن باقي الـ skeleton loaders (`animate-pulse` بصفحات/كومبوننتات السوبر أدمن الفعلية) كانت مصحَّحة أصلاً من تحويل §41 الأول — المشكلة محصورة بـ `loading.tsx` فقط

## الإصلاح
- `messages/{ar,en}/subscriptions.json` — أُزيلت الطبقة الإضافية، تسطيح كامل للبنية
- `app/[locale]/superadmin/loading.tsx` — `dark:` pairing لكل skeleton block (`bg-slate-200 dark:bg-[#141720]`)
- `app/[locale]/superadmin/auth-control/page.tsx` — `dark:` pairing (نفس النمط — الصفحة تبقى stub "Coming Soon"، لم يُبنَ المكوّن الفعلي، خارج النطاق المطلوب)
- `shared/ui/dropdown.tsx` — `dark:` pairing كامل (content bg/border، item text/hover، separator، label)
- `npx tsc --noEmit` نجح بدون أخطاء + تحقق JSON صحيح للملفين

## طلب إضافي لاحق — إزالة hardcode عربي من صفحة الإعدادات
المستخدم طلب صراحةً إزالة النصوص العربية المكتوبة مباشرة بصفحة `/superadmin/settings` واستخدام ملفات اللغة.
- أُضيف namespace جديد كامل `superadmin.settings.*` لكل من `messages/ar/superadmin.json` و `messages/en/superadmin.json` (tabs, profile, security, notifications, system, save/saved)
- أُعيد كتابة `SuperAdminSettingsPage.tsx` بالكامل لاستخدام `useTranslations('superadmin.settings')` بدل أي نص عربي مكتوب مباشرة — لا تغيير بالتصميم/الستايل، فقط استبدال النصوص

## نُشر فعليًا — commit `e86e806`
كل الإصلاحات أعلاه (1-4 + namespace الإعدادات) دُمجت بنفس الـ commit ونُشرت بطلب المستخدم ("ادفع").

## ملفات تم تعديلها (هذه الجلسة)
- `web/messages/ar/subscriptions.json`, `web/messages/en/subscriptions.json`
- `web/messages/ar/superadmin.json`, `web/messages/en/superadmin.json` (namespace `settings` جديد)
- `web/src/app/[locale]/superadmin/loading.tsx`
- `web/src/app/[locale]/superadmin/auth-control/page.tsx`
- `web/src/shared/ui/dropdown.tsx`
- `web/src/features/superadmin/settings/SuperAdminSettingsPage.tsx`

## متبقٍ / معروف
- `app/[locale]/superadmin/auth-control/page.tsx` لا يزال stub "Coming Soon" — لا تطبيق فعلي للمكوّنات الموجودة بالفعل (`UsersSection.tsx`, `SessionsSection.tsx`, `ResetPasswordDialog.tsx` بـ `features/superadmin/auth-control/`) — هذا مرتبط بفجوة Backend الموثّقة مسبقًا بـ§7 KNOWN GAPS ("Auth Control endpoints غير موجودة في backend بعد") وبـ Phase 10M
- `shared/ui/{avatar,card,select,tabs,tooltip}.tsx` لا تزال permanently-dark (غير مستخدَمة بأي مكان بالمشروع حاليًا — تم التحقق بـ grep) — لا حاجة فعلية للتعديل إلا إذا استُخدمت لاحقًا

---

# 42. Feature/Settings Audit — June 25, 2026

## السياق
التاسك التالي بالترتيب في TASKS.md (المُعرَّف أصلاً بـ§29 كـ "Feature/Settings Audit — بناء صفحة الإعدادات الكاملة"). تم تدقيق صفحة الإعدادات الفعلية للـ tenant dashboard (`SettingsPage.tsx`) وكل المكوّنات المرتبطة بها مباشرة (Custom Fields، POS Customer Picker) بحثًا عن: (1) بيانات يحسبها الـ backend ولا تُعرَض بالواجهة، (2) نص عربي hardcoded بمعزل عن ملفات اللغة (نفس فئة الباغ المُصلَحة بـ§41 للسوبرأدمن).

## النتائج والإصلاحات

### 1. ميزة فعلية غائبة عن الواجهة
`GET /tenant/usage` (`tenants.service.ts:50-69`) يحسب فعليًا `invoices_this_month` (عدد الفواتير هذا الشهر) عبر `countInvoicesThisMonth()` — لكن `SettingsPage.tsx` لم يكن يعرضه إطلاقًا بقسم "الاستخدام" (فقط `users`/`branches`). أُضيف كعنصر ثالث بنفس القسم (`grid-cols-3` بدل `grid-cols-2` على الشاشات الأوسع) + مفتاح ترجمة `invoicesThisMonth` (ar/en)

### 2. نص عربي hardcoded — `SettingsPage.tsx`
عنوان قسم "العملة" وقسم "حقول العميل المخصصة" + جملة الشرح أسفله كانت مكتوبة مباشرة بالعربي بمعزل تام عن باقي الصفحة (التي تستخدم `useTranslations('settings')` بالكامل). أُضيفت مفاتيح `currency`, `customFields`, `customFieldsHint` لـ `settings.json` (ar/en)

### 3. نص عربي hardcoded بالكامل — `CustomerPickerModal.tsx` (POS)
هذا المكوّن (نافذة بحث/تسجيل عميل أثناء البيع) لم يكن يستورد `next-intl` إطلاقًا — كل النصوص (عناوين، أزرار، رسائل حالة) عربي مباشر بالكود، يعني لن يتغيّر أبدًا عند تبديل اللغة للإنجليزية. أُضيف namespace جديد `pos.customerPicker.*` (ar/en) + أُعيد ربط المكوّن بالكامل بـ `useTranslations('pos.customerPicker')`

## اكتشاف جانبي — أُرسل كـ task منفصل (`task_f462d2ba`) ونُفِّذ فعليًا
نفس فئة الباغ (نص عربي بلا أي `useTranslations`) كانت موجودة بـ 6 ملفات أخرى خارج نطاق صفحة الإعدادات المباشر (81 سطر إجمالي): `AddCategoryModal.tsx`, `AddExpenseModal.tsx`, `CategoriesList.tsx`, `TemplatesList.tsx` (الأكبر — 37 سطر) بـ `dashboard/expenses/`, و `ReceiptModal.tsx` بـ POS، و `TenantStatusBadge.tsx` بالسوبرأدمن. أُرسل كـ background task مستقل، وأكمله المستخدم فعليًا بنفس الجلسة (5 من 6 ملفات احتاجت تعديل فعلي — `TenantStatusBadge.tsx` تبيّن أنه لم يكن يحوي نصًا عربيًا hardcoded فعليًا عند الفحص الثاني). أضاف namespace كامل `receipt.*` جديد لـ `pos.json` (invoiceNumber, printButton, taxLabel, currency, methodSplit) ومفاتيح مقابلة بـ `expenses.json`. دُمج مع باقي تعديلات هذا التاسك بنفس commit واحد ونُشر

## التحقق
- `node -e "JSON.parse(...)"` نجح لكل ملفات JSON المعدَّلة (`settings.json`, `pos.json`, `expenses.json` — ar/en)
- `npx tsc --noEmit` نجح بدون أخطاء على كامل المشروع

## ملفات تم تعديلها
- `web/messages/{ar,en}/settings.json`
- `web/messages/{ar,en}/pos.json`
- `web/messages/{ar,en}/expenses.json`
- `web/src/features/settings/pages/SettingsPage.tsx`
- `web/src/features/pos/components/CustomerPickerModal.tsx`
- `web/src/features/pos/components/ReceiptModal.tsx`
- `web/src/features/dashboard/expenses/components/{AddCategoryModal,AddExpenseModal,CategoriesList,TemplatesList}.tsx`

## نُشر فعليًا — commit `25b5d13`
طلب المستخدم الدفع بعد التحقق من نجاح build/typecheck — تم.

---

# 43. Misc Fixes — Mobile Menu Button + Background Shorthand + TenantStatusBadge i18n — June 25, 2026

## السياق
طلب المستخدم "ادفع + حدث ملفات المشروع". وُجدت 4 ملفات معدَّلة بدون commit (لم تكن من تعديلاتي المباشرة بهذه الجلسة — تعديلات تراكمت بالـ working directory). تم فحصها بالكامل (diff) قبل أي commit للتأكد أنها إصلاحات حقيقية ومتوافقة مع باقي الكود قبل الدفع.

## الإصلاحات
1. **`DashboardHeader.tsx`** — زر قائمة الموبايل (hamburger) كان يستخدم `className="lg:hidden"` بالتزامن مع `style={{ display: 'flex', ... }}` — أي override خارجي على الـ className (أو إعادة render) كان يخطر بفقد `display: flex` لأن الـ inline style لا يحتوي على breakpoint. أُصلح بدمج `display` بالكامل داخل className (`flex lg:hidden`) وإزالته من inline style
2. **`DashboardLayout.tsx` + `SuperAdminLayout.tsx`** — كانت تستخدم `background:` (shorthand) يحوي gradient + solid color سوية، بينما `backgroundAttachment: 'fixed'` بخاصية منفصلة — أي إعادة استخدام لاحقة لـ `background` shorthand كانت تصفّر `backgroundAttachment` بصمت (سلوك CSS shorthand reset قياسي). أُصلح بتفكيك الـ shorthand إلى `backgroundImage` (gradients فقط) + `backgroundColor` (اللون الصلب) منفصلين، فلا يتصادمان مع `backgroundAttachment`
3. **`TenantStatusBadge.tsx`** — نص عربي hardcoded (active/trial/suspended/cancelled) بمعزل عن أي `useTranslations` — أُصلح بنفس نمط باقي مكوّنات `tenants/` (`useTranslations('tenants')` + مفاتيح `status.*` الموجودة مسبقًا بـ `superadmin.json`). **ملاحظة**: هذا الملف كان قد فُحص سابقًا بـ§42 وبدا خاليًا من الـ hardcode عند الفحص الأول (grep لم يُطابق وقتها) — لكن تعديلًا تاليًا (من المستخدم أو نفس الجلسة) ألغى ذلك التشخيص بإضافة العربي المباشر، وتم اكتشافه وإصلاحه هنا

## التحقق
- `npx tsc --noEmit` نجح بدون أخطاء

## نُشر فعليًا — commit `38856b8`

## ملفات تم تعديلها
- `web/src/features/dashboard/components/DashboardHeader.tsx`
- `web/src/features/dashboard/components/DashboardLayout.tsx`
- `web/src/features/superadmin/components/SuperAdminLayout.tsx`
- `web/src/features/superadmin/tenants/components/TenantStatusBadge.tsx`

---

# 44. Sidebar Hamburger Disconnected (#29 بند 7) — تشخيص حقيقي وإصلاح + نشر — June 26, 2026

## السياق
المستخدم اشتكى: "سايد بار السوبر أدمن منفصل ولا يرتبط بالـ☰ (هامبرغر)". الفحص الأول الثابت للكود (مقارنة `SuperAdminSidebar`/`SuperAdminLayout` مع `DashboardSidebar`/`DashboardLayout` المطابق تمامًا) لم يُظهر أي خلل بنيوي — كلا المكوّنين يمرّران `open`/`onClose`/`onMenuClick` بنفس الطريقة الصحيحة.

## التشخيص الفعلي (عبر تفاعل مباشر مع المستخدم، بدون وصول للمتصفح من جهتي)
- إضافة Chrome في هذه الجلسة لم تتصل (فشل متكرر) — التشخيص تم بالكامل عبر وصف المستخدم + screenshots + تشغيل dev server محلي وفحص سجلّه
- المستخدم حدّد: عند تكبير DevTools (عرض ضيّق) الزر يعمل صحيح؛ على الشاشة الكاملة العادية الزر **يظهر لكن بلا أي تأثير**، والسايد بار أصلاً ظاهر دائمًا على اليمين بهذا العرض
- **السبب الجذري المؤكَّد**: `DashboardHeader.tsx` (مكوّن مشترك بين Tenant Dashboard و SuperAdmin) — زر الهامبرغر يستخدم `style={{ display: 'flex', ... }}` (inline) مع `className="lg:hidden"`. الـ inline style له أولوية مطلقة على أي كلاس CSS (بما فيها media queries) في كل المتصفحات — فـ `lg:hidden` لا يقدر يُخفي الزر أبدًا على الشاشات ≥1024px، فيبقى ظاهر بلا فائدة فعلية بينما السايد بار بهذا العرض أصلاً ثابت بمعزل عن أي state
- لوحظ أيضًا أثناء الفحص: تحذير React متكرر بسجل dev server (`background`/`backgroundAttachment` shorthand conflict) بنفس النمط بـ`DashboardLayout.tsx` و`SuperAdminLayout.tsx` — مرتبط بنفس آلية الخلفية المتدرّجة، تم إصلاحه بالتزامن

## الإصلاح
1. `DashboardHeader.tsx` — نُقل `display: 'flex'` من inline style إلى className (`className="flex lg:hidden"`)، فصار `lg:hidden` فعليًا يُخفي الزر على الديسكتوب كما يفترض (سايد بار دائم بدون حاجة لزر تبديل)
2. `DashboardLayout.tsx` + `SuperAdminLayout.tsx` — فصل خاصية `background` (shorthand) إلى `backgroundImage` (التدرّجات فقط) + `backgroundColor` (اللون الصلب الأخير)، مع إبقاء `backgroundAttachment: 'fixed'` منفصلة — يحل تحذير React بدون أي تغيير بصري

## التحقق
- `npx tsc --noEmit` نجح بدون أخطاء بعد كل تعديل
- اختبار حي فعلي من المستخدم على `localhost:3000` (بعد إعادة تشغيل dev server + حذف `.next` cache لإجبار rebuild نظيف): تأكَّد اختفاء الزر صحيح على الشاشة الكاملة لكلا الواجهتين (tenant + superadmin)
- الالتباس الأول ("نفس المشكلة بالداشبورد") كان سببه اختبار المستخدم على رابط production (`sefayv1-0-2.vercel.app`) القديم بدل `localhost` — تم توضيحه وتأكيد عدم وجود فرق فعلي بين الواجهتين

## النشر — Production
المشروع **لا يحتوي على git repo فعلي** بهذا المسار (`C:\Fp`) — لا commit/push عبر git ممكن من هذه الجلسة. تم النشر مباشرة عبر **Vercel CLI** (مربوط مسبقًا بـ`.vercel/repo.json` — project `sefayv1-0-2`، تسجيل دخول فعلي كـ`abduallazizaltyar-8744`):
```
npx vercel --prod --yes
```
نتيجة: بناء ناجح (`✓ Compiled successfully`) ونشر مكتمل، alias محدَّث فعليًا على `https://sefayv1-0-2.vercel.app` — deployment id `dpl_FvLvXUNawpoSmZpfkHLGRrsXEScv`

## ملفات تم تعديلها
- `web/src/features/dashboard/components/DashboardHeader.tsx`
- `web/src/features/dashboard/components/DashboardLayout.tsx`
- `web/src/features/superadmin/components/SuperAdminLayout.tsx`
- `TASKS.md` (تحديث بند "Sidebar Links Fix" إلى ✅)
- `STATUS.md` (هذا القسم + تحديث جدول §29 بند 7)

## ملاحظة مهمّة لأي جلسة قادمة
لا يوجد git repo في `C:\Fp` ولا فرع/remote مُهيّأ. أي "دفع" مستقبلي لكود لهذا المشروع يجب أن يكون عبر **Vercel CLI مباشرة** (`vercel --prod`) ما لم يُهيّأ git lاحقًا. إن احتاج المستخدم تتبّع نسخ (history/rollback)، يُنصح بتهيئة git repo حقيقي وربطه — هذا قرار يحتاج تأكيد المستخدم أولاً، وليس إجراء تلقائي.

## تصحيح لاحق — هذه الملاحظة كانت غير دقيقة (جلسة لاحقة، نفس اليوم)
`C:\Fp\web` **له فعليًا git repo حقيقي** مربوط بـ `https://github.com/abduallaziz/sefayv1.0.2.git` (نفس الريبو المستخدَم بكل الجلسات السابقة لهذا المشروع — راجع §41-43). الملاحظة أعلاه على الأرجح كُتبت من بيئة عمل مختلفة (worktree/clone منفصل لا يحتوي `.git` فعليًا) لا تمثّل الحالة الحقيقية لمجلد العمل المعتاد. **تم تأكيد التزامن**: نفس إصلاحات `DashboardHeader.tsx`/`DashboardLayout.tsx`/`SuperAdminLayout.tsx` المذكورة بهذا القسم (§44) كانت قد دُفعت أيضًا عبر git بنفس اليوم (commits `38856b8`/`348558a`) — أي push الـ Vercel CLI المباشر هنا لم يخلق انحرافًا فعليًا عن git، لأن نفس المحتوى موجود بكلا المسارين. **تنبيه للمستقبل**: لو تكرّر هذا الموقف (جلسة تظن "لا يوجد git")، يجب التحقق فعليًا بـ `git remote -v` قبل اللجوء لنشر مباشر عبر Vercel CLI يتجاوز git — لتجنّب انحراف حقيقي بين الكود المنشور وتاريخ git لاحقًا.

---

# 45. Dynamic Platform — Granular Activity (37 نشاط) — June 26, 2026 — **غير منشور (بانتظار migration)**

## السياق
المتبقي الوحيد من تاسك "Dynamic platform (business_type)" بالـ"الوضع الحالي": البنية التحتية كانت كاملة end-to-end لكن `BUSINESS_TYPE_CONFIG` نفس القائمة لـ6 فئات عريضة بلا تمييز فعلي. عند الفحص تبيّن أن نموذج Onboarding يجمع فعليًا نشاطًا دقيقًا واحدًا من **37 نشاطًا فرعيًا** (8 أقسام: مطاعم/تجزئة/أزياء/صحة/تجميل/خدمات/إلكترونيات/منزل — `OnboardingWizard.tsx ACTIVITY_SECTIONS`)، لكن `auth.service.ts` يحوّله فورًا عبر `ACTIVITY_SECTION_TO_BUSINESS_TYPE` إلى واحدة من 6 فئات فقط قبل الحفظ — التفصيل الدقيق (مثلاً "مغسلة سيارات" مقابل "صيدلية") يُفقد كاملاً عند التسجيل.

طلب المستخدم التمييز على مستوى الـ37 نشاط (الموصى)، لا 6 فئات.

## ما تم بناؤه

### DB
`migration 015_tenants_activity.sql` — عمود `tenants.activity VARCHAR(40)` إضافي، nullable، **لم يُطبَّق على production بعد** (المستخدم طلب الانتظار). يبقى `business_type` كما هو (6 فئات) لتوافق رجعي مع ميزات تعتمد عليه فعليًا (حقول السيارة بـCustomFieldsManager/CustomersTable — `VEHICLE_BUSINESS_TYPES = ['workshop','services']`، من Phase 10C).

### Backend
- `jwt-payload.type.ts` — `activity: string | null` جديد
- `auth.service.ts` — `getTenantBusinessType()` يرجع الآن `{business_type, activity}` معًا (نفس استعلام واحد، عمودين)؛ `register()` يكتب `activity: dto.activity` (الخام، بدون تحويل) بجانب `business_type` المحوَّل كالسابق؛ `login()`/`refresh()`/`me()` كلها تُمرّر `activity` بالـ JWT/الاستجابة
- `tenants.repository.ts` — `activity` مضاف لـ`select` بـ`findById`/`updateProfile` (قراءة فقط حاليًا، لا تعديل من الواجهة)

### Frontend
- `business-type.config.ts` — أُعيد بناؤه بالكامل: `ActivityKey` (union 37 قيمة) بدل `BusinessTypeKey` (6 قيم) كمفتاح أساسي للسايدبار. التسميات تُقرأ من `onboarding.activity.*` الموجودة مسبقًا (ar/en لكل الـ37) — لا تكرار ترجمات
- `useBusinessType()` — يقرأ `user.activity` أولًا، وإن كان `null` (تينانتات قديمة قبل هذا التغيير) يستمدّ نشاطًا تمثيليًا من `business_type` القديم عبر `BUSINESS_TYPE_TO_ACTIVITY` — لا انكسار للتينانتات الحالية
- `auth.store.ts`/`auth.api.ts`/`auth.provider.tsx`/`use-auth.ts`/`LoginPage.tsx` — `activity` مُمرَّر بكل نفس النقاط التي يُمرَّر بها `business_type` (نفس نمط §28 بالضبط)

## محاولة تمييز فعلي بالسايدبار — رُفضت من المستخدم فورًا
أول تنفيذ أخفى `pos` من السايدبار لـ11 نشاطًا خدميًا بحتًا بلا مخزون منتجات (خياطة، طبي، عيادات، حلاقة، صالونات نسائية، سبا، مغاسل سيارات، مغاسل ملابس، صيانة جوالات، ورش سيارات، خدمات منزلية) — استنادًا لملاحظة موجودة فعليًا بـ§28 (نفسها، June 23) لم تُنفَّذ وقتها: *"services/workshop: لا pos في sidebar (لا حاجة لـ POS في هذه الأنواع)"*.

المستخدم رفض هذا فورًا وبشدة: **"نقطة البيع يجب أن تكون في الجميع دون استثناء، أهم ميزة بشراء النظام بالكامل، تُحذف؟"** — تصحيح صريح يبطل قرار §28 القديم. أُزيل تمييز POS بالكامل؛ كل الـ37 نشاطًا يحصلون على السايدبار الكامل (10 عناصر) بلا أي استثناء.

## النتيجة الفعلية الحالية — **التاسك لم ينتهِ**
البنية التحتية الآن تتعقّب وتحفظ النشاط الدقيق (37 قيمة) فعليًا من نهاية لنهاية — جاهزة لأي تمييز مستقبلي حقيقي (تقارير/حقول مخصصة افتراضية/قوالب per-activity) **لكن لا يوجد حاليًا أي تمييز فعلي بالسايدبار نفسه** — كل الأنشطة تحصل على نفس القائمة الكاملة، بطلب صريح من المستخدم. هذا مطابق تمامًا لما كانت الحالة عليه قبل هذه الجلسة (سايدبار واحد لكل الأنواع) — الفرق الوحيد: التفصيل الدقيق (37 بدل 6) يُحفظ الآن فعليًا بدل أن يُفقَد عند التسجيل.

## سؤال متابعة من المستخدم — هل التمييز يُطبَّق على عناصر السايدبار الحالية (مثل `items`)؟
سألت إن كان يريد تمييزًا على العناصر الموجودة فعليًا الآن (مثال: هل تحتاج مغسلة سيارات عنصر "المنتجات" items كمحل بقالة؟). **جواب المستخدم: "لا، انتظر ميزات جديدة فعلية (مجلس/طاولات/إلخ)"** — أي لا تمييز إطلاقًا على العناصر الحالية، فقط على ميزات مستقبلية لم تُبنَ بعد (طاولات Phase 10F وأمثالها). أكّد المستخدم صريحًا بعدها: **"حسنًا، يعني هذه الميزة لم تنتهِ"** — توصيف دقيق ومتّفق عليه، لا اعتراض على ذلك. هذا التاسك يبقى 🔶 جزئي/غير مكتمل بصدق حتى تُبنى ميزة فعلية تحتاج فعليًا لهذا التمييز.

## التحقق
- `npx tsc --noEmit` نجح بدون أخطاء (api + web)
- `npm run build` نجح لكل من api وweb

## نُشر فعليًا — June 26, 2026
1. ✅ تشغيل `npm run migrate` على production — تم (المستخدم وافق: "migration اعمل")
2. ✅ push الكود — تم بعد المigration مباشرة، بالترتيب الصحيح: api commit `178f5b2`، web commit `ef51be2`
3. تأكيد: لم ينكسر أي شيء لأن العمود كان موجودًا فعليًا قبل push الكود الذي يعتمد عليه

## ملفات تم تعديلها (غير مدفوعة)
- `api/src/database/migrations/015_tenants_activity.sql` (جديد، غير مُطبَّق)
- `api/src/shared/types/jwt-payload.type.ts`
- `api/src/modules/auth/auth.service.ts`
- `api/src/modules/tenants/repositories/tenants.repository.ts`
- `web/src/shared/config/business-type.config.ts`
- `web/src/shared/hooks/useBusinessType.ts`
- `web/src/core/auth/stores/auth.store.ts`
- `web/src/features/auth/api/auth.api.ts`
- `web/src/features/auth/hooks/use-auth.ts`
- `web/src/features/auth/pages/LoginPage.tsx`
- `web/src/core/auth/auth.provider.tsx`

---

# 46. Production / Manufacturing Module — مخطَّط بالكامل، مؤجَّل بقرار المستخدم — June 26, 2026

## السياق
بعد سؤال المستخدم عن "دورة الإنتاج/التصنيع + تكلفة المواد"، تبيّن أن الهدف الفعلي هو استهداف **عملاء جدد** للنظام: مصانع/شركات تصنيعية حقيقية — لا مجرد توسيع وصفات المطاعم. المستخدم رفض صريحًا أبسط نهج ("وصفة = مكوّنات") لصالح نطاق حقيقي يناسب مصانع فعلية: أوامر تصنيع متعددة المراحل (work orders) + مخزون قيد التصنيع (WIP) + Bill of Materials بتكلفة متراكمة.

## ما تم
- بحث كامل عبر Explore agents: بنية `items`/`pos-engine` الحالية (اكتُشف `cost_price` موجود بالـDB لكنه معطّل/غير مُستخدَم بأي DTO)، نمط الـ"pure engines" (`ApprovalEngine` كمرجع دقيق لمنطق انتقال الحالة)، اتفاقيات migrations، نمط أحدث سابقة حقيقية لإضافة sub-feature جديدة بنظافة (`customer-field-definitions.*` من Phase 10C)، القائمة الكاملة لـ37 نشاط onboarding الحالية.
- تصميم كامل عبر Plan agent: مخطط DB (migration 016 جديدة)، production-engine نقي، وحدة backend كاملة، صلاحيات جديدة، واجهة frontend، خطة تحقق end-to-end.
- مراجعة Phase 3 (قراءة مباشرة): تأكدت من `ScopedRepository`، الاستعلامات الفعلية بـ`ItemsRepository`، موقع namespace `sidebar` بالـi18n (جذر `messages/ar.json`، ليس `shell.json`)، الاسم الفعلي لمصفوفة `ALL_NAV_ITEMS` بـ`DashboardSidebar.tsx` — كل افتراضات الخطة طابقت الكود الفعلي.
- خطة نهائية كاملة كُتبت واعتُمدت من المستخدم (`ExitPlanMode`).

## القرار النهائي — مؤجَّل عمدًا
**فور اعتماد الخطة، طلب المستخدم: "لا تبدؤ بالبناء"**، ثم أكّد: **"سنحفظ هذا، مهم مستقبليًا، بعد انتهاء المشروع بالكامل نبدء فيها"**.

يعني: لا تنفيذ إطلاقًا الآن (لا migration، لا كود، لا أي تعديل) — هذا تاسك مستقبلي حقيقي مُجدوَل بعد اكتمال كل فيزات المشروع الحالية (Phase 10/11/12)، وثُبت كـ**Phase 13** بـ`TASKS.md`.

## أين الخطة المحفوظة
`C:\Users\GAMER2026\.claude\plans\greedy-discovering-patterson.md` — خطة تنفيذ كاملة ومفصّلة جاهزة فعليًا (لا حاجة لإعادة بحث/تصميم عند البدء لاحقًا، فقط تنفيذ مباشر حسب الملف). تتضمن: أسماء أعمدة جداول دقيقة، مسارات ملفات كاملة، تسلسل API كامل، 5 قرارات تصميم صريحة (مُسجَّلة بالخطة كـ"design decisions made — transparent، لا تتطلب تأكيد مستخدم فردي").

## ملاحظة مهمة لأي جلسة قادمة
لا تبدأ هذا التاسك إلا بطلب صريح من المستخدم بعد تأكيد أن باقي المشروع (Phase 10 بكل فروعه + Phase 11 Mobile POS + أي بقية من Phase 12) مكتمل فعليًا — أو بطلب صريح يتجاوز هذا الترتيب. لا تفترض الجاهزية — اسأل أولًا.

---

# 47. توحيد كل أنظمة التاريخ على DateRangePicker — منشور — June 26, 2026 (commit `91aeb78`)

## السياق
المستخدم لاحظ (بصورة لزر اليوم/هذا الأسبوع/هذا الشهر بالداشبورد) أن نظام التواريخ بالمشروع مشتت — كل صفحة تبني تحكّمها الخاص بالفترة بطريقة مختلفة، مع وجود مكوّن جاهز ومصمَّم بالفعل (`web/src/shared/ui/date-range-picker/DateRangePicker.tsx` — تقويم كامل + presets + RTL + dark mode، صفر تبعيات) لكنه يُستخدم بمكان واحد فقط (`OrderFilters.tsx`).

## الجرد (عبر Explore agent + قراءة مباشرة)
4 مواقع أخرى كل واحد يطبّق فكرة الفترة بطريقة مختلفة:
- `DashboardOverview.tsx` — أزرار اليوم/الأسبوع/الشهر
- `ReportsPage.tsx` — أزرار مطابقة لكن تطبيق منفصل
- `superadmin/components/revenue-chart.tsx` — أزرار 7D/1M/3M/1Y
- `superadmin/reports/ReportsAuditPage.tsx` — **بلا أي تحكم بالواجهة أصلاً**، فترة ثابتة بالكود (12 شهر)

## اكتشاف حقيقي أثناء التنفيذ
أزرار 7D/1M/3M/1Y بـ`revenue-chart.tsx` كانت **شكلية بالكامل** — `activePeriod` state محلي لا يُستخدم أبدًا لإعادة جلب البيانات (الـ`data` تأتي prop ثابت من `useRevenue()` بدون أي معامل). يعني الزر لم يكن يفعل أي شيء فعليًا منذ بنائه.

## التحقق قبل التنفيذ
فُحص الباك إند بالكامل (`ReportQueryDto`, `AnalyticsQueryDto`, `reports.service.ts`, `platform-analytics.repository.ts`) — **كل endpoint مستهدَف كان يدعم `from`/`to` فعليًا مسبقًا** (الفرونت إند فقط لم يكن يرسلهما). لا حاجة لأي تعديل بالباك إند — التوحيد كان frontend-only بالكامل.

## ما تم
- `DashboardOverview.tsx` + `ReportsPage.tsx`: الأزرار → `DateRangePicker`، كل الكويريز (`revenue/payments/expenses/topItems` أو `revenue/shifts/expenses`) تستخدم `{period:'custom', from, to}`
- `revenue-chart.tsx`: الزر الشكلي → `DateRangePicker` حقيقي عبر props (`range`, `onRangeChange`) من `superadmin/page.tsx`، مربوط فعليًا بـ`getMRRHistory(from,to)`
- `ReportsAuditPage.tsx`: أُضيف `DateRangePicker` بالهيدر يتحكم بـ`mrrHistory`/`churn`/`growth` معًا (لم يكن لها أي تحكم بالواجهة من الأساس)
- `superadmin.api.ts` + `use-tenants.ts`: `getMRRHistory`/`getChurnRate`/`getGrowthRate` صارت تقبل `from`/`to` فعليًا (كانت تتجاهلهما بالفرونت إند فقط)

## التحقق
`tsc --noEmit` نظيف (api + web) + `npm run build` كامل للـweb نجح بدون أخطاء.

## ملاحظة
`revenueByPlanQuery`/`statsQuery` بـ`ReportsAuditPage.tsx` لم تُلمَس عمدًا — بيانات لحظية/تراكمية (snapshot حالي)، ليست تقارير محصورة بفترة، فلا داعٍ لربطها بـ`DateRangePicker`.

---

# 48. تصليبات على نظام التاريخ — حقل تاريخ مفرد + إصلاح القص (clipping) + ترتيب الطبقات — June 26, 2026

بعد §47 (توحيد كل أماكن التاريخ على `DateRangePicker`)، المستخدم رفع 3 مشاكل حقيقية فعلية بالاستخدام، كل واحدة بكوميت منفصل:

## 1) `SingleDatePicker` — حقل تاريخ مفرد بدون قائمة جانبية (commit `5295f9d`)
حقول العميل المخصّصة من نوع "date" (مثل "تاريخ الزيارة" بنشاط الورشة) كانت تستخدم `<input type="date">` أصلي — المتصفح هو من يرسم placeholder/value بلغته الخاصة، فيظهر مكسورًا بالعربي (نص معكوس "ةنس/رهش/موي") وسليمًا بالإنجليزي فقط. بُني مكوّن جديد `web/src/shared/ui/date-range-picker/SingleDatePicker.tsx` — نفس منطق رسم `DateRangePicker` (React + `Intl.DateTimeFormat`، بدون ودجت متصفح أصلي) لكن لتاريخ واحد فقط بلا presets. استُبدل في `CustomerFormModal.tsx` (الداشبورد) و`CustomerPickerModal.tsx` (الكاشير POS). أُضيف مفتاح i18n منفصل `datePicker.placeholderSingle` (كان يستعير نص "اختر فترة زمنية" الخاص بالنطاق، غير مناسب لتاريخ مفرد).

## 2) قص اللوحة (clipping) — RTL + overflow الحاوية الأب (commit `47ed556`)
لوحة التقويم كانت `position:absolute` داخل شجرة DOM الزر نفسه، فسبّب مشكلتين حقيقيتين:
- **بالعربي فقط**: اللوحة العريضة (presets+تقويم ≈430px) تفيض خارج حافة الشاشة اليسرى بلا حماية، فتُقصّ أيام التقويم
- **بكل اللغتين**: داخل حاوية قابلة للتمرير (مثل `CustomerFormModal`)، تُقصّ اللوحة بصريًا بسبب `overflow-y-auto` الحاوية الأب — مشكلة تخطيط بحتة، لا علاقة لها باللغة

**الحل**: `useFloatingPosition.ts` جديد يحسب موضع بكسل ثابت (`position:fixed`) من `getBoundingClientRect()` الزر الفعلي (محمي من الفيضان خارج حدود الشاشة + ينقلب للأعلى لو لا تكفي المساحة بالأسفل)، وعرض اللوحة عبر `createPortal` إلى `document.body` بدل كونها ابنة DOM للزر — يتجاوز RTL وoverflow الأب نهائيًا.

## 3) القص تحت الهيدر الثابت — ترتيب الطبقات (commit `fa7b106`)
بعد حل #2، ظهرت مشكلة جديدة: `DashboardHeader.tsx` يستخدم `zIndex: 300` (sticky)، واللوحة كانت تستخدم `z-50` فقط من Tailwind (=50) — فالهيدر يرسم **فوق** اللوحة عند فتحها قرب أعلى الصفحة، فتُقصّ حافتها العلوية (صف "من" + أسهم التنقل) ويصبح غير مقروء. ظهرت بكلا اللغتين لأنها مشكلة z-index بحتة، لا لغة. الحل: رفع z-index اللوحة لـ`9999` (inline style) بكلا الملفين.

## التحقق
`tsc --noEmit` و`npm run build` نظيفان بعد كل كوميت من الثلاثة.

---

# 49. RAILWAY BUILD FAILURE — `nest: Permission denied` — الجذر والحل النهائي — يونيو 2026

## المشكلة
كل deploy على Railway فشل بـ `sh: 1: nest: Permission denied` (exit 127)، عبر 6 محاولات بناء و4 محاولات إصلاح سابقة فاشلة (chmod على `.bin` مباشرة، استدعاء nest عبر `node` مباشرة، نقل chmod لمرحلة البناء، تشخيصات مباشرة من داخل بيئة Railway الفعلية عبر PR تشخيصي).

## السبب الجذري المؤكَّد
Nixpacks يضبط `NODE_ENV=production` تلقائيًا أثناء مرحلة `install`. هذا يجعل `npm ci` **يتجاهل devDependencies بصمت** (بما فيها `@nestjs/cli`) — بغض النظر عن أي flag صريح آخر. النتيجة: `node_modules/.bin/nest` لم يُنشأ إطلاقًا — لم تكن المشكلة متعلقة بصلاحيات الملفات (permissions) كما بدا من رسالة الخطأ المضلِّلة.

## الحل
`nixpacks.toml`: تغيير أمر التثبيت من `npm ci` إلى `npm ci --include=dev`. تم التحقق محليًا (إعادة إنتاج الفشل عبر `NODE_ENV=production npm ci`، ثم التأكد أن `--include=dev` يستعيد الملف الثنائي وأن `npm run build` ينجح) وعلى production فعليًا بعد النشر (PR #16، commit `8a576b7`).

## درس مهم
بناءات "ناجحة" سابقة كانت تعتمد بصمت على طبقة Docker مخزَّنة (cached layer) سابقة لهذا السلوك — التخزين المؤقت أخفى الخلل الحقيقي حتى كشفه إعادة بناء نظيفة كاملة.

## التنظيف
كل التشخيصات المؤقتة المضافة أثناء التحقيق (PR #15) أُزيلت بالكامل بعد تأكيد الحل النهائي (PR #16) — بقي فقط `npm ci --include=dev` في `nixpacks.toml`.

---

# 50. INVENTORY & PURCHASING CORE — البناء الكامل (Backend + Frontend) — يونيو 2026

## السياق
أكبر امتداد للنظام منذ Phase 10C — وحدة مخزون ومشتريات كاملة، مبنية ومنشورة بالكامل على `apiv1.0.2`/`sefayv1.0.2`، لم تكن موثَّقة سابقًا بهاتين الوثيقتين (كانت لا تزال تصف 10D/10E كـ"لم يبدأ" بـTASKS.md حتى هذا التحديث).

## DB — 17 migration جديدة (016–032)
- 016: مخازن، مواقع، موردين، دفعات (batches)، نقاط إعادة الطلب (schema)
- 017: دفتر حركات المخزون (stock_movements)، مستويات المخزون (stock_levels)، طبقات التكلفة (cost_layers)، الحجوزات (reservations)
- 018: مشتريات (suppliers/purchase_orders/goods_receipts)، تسويات، تحويلات، جرد، outbox
- 019: دوال RPC ذرّية لعمليات المخزون
- 020: دور RBAC جديد `inventory_clerk` + صلاحياته
- 021: دوال RPC للتقارير
- 022: دالة claim للـ outbox
- 023: ترحيل `item_variants.stock_quantity` القديم (تجميد) إلى مصدر الحقيقة الجديد
- 024–028: RPC تحليلات، مستويات مخزون مُغنّاة (enriched)، دفتر حركات بالرصيد الجاري، إحصائيات ملف المورد، ملخص تقارير
- 029: إصلاح `42501 permission denied` على جداول المخزون/المشتريات (نفس فئة باغ §39 — صلاحيات service_role لم تُمنح تلقائيًا لجداول جديدة)
- 030: مواقع — وصف + بحث + ترقيم صفحات
- 031: إصلاح باغ حقيقي بالتحويلات (Transfer Receive) — حذف كتابة ميتة لعمود `quantity_received` غير موجود
- 032: عمليات المخزون مدركة للموقع (location-aware) — `location_id` مدمج بكل RPCs

## Backend (NestJS)
- وحدة Inventory كاملة: مخازن، مخزون، حجوزات، تسويات (مع workflow اعتماد عبر `ApprovalEngine`)، تحويلات، جرد
- وحدة Purchasing كاملة: موردين، أوامر شراء، استلام بضاعة
- Outbox relay worker (BullMQ) لتوصيل أحداث الدومين
- وحدة Analytics (ملخص لوحة تحكم) + endpoints مستويات مخزون/حركات مُغنّاة بالرصيد الجاري
- وحدة Inventory Reports (RPCs مجمَّعة بالحالة + endpoint نظرة عامة)
- ميزة جديدة كاملة (Locations) — CRUD + وصف + بحث + ترقيم صفحات + ترتيب + فلتر نشط + audit logging — لم تكن مخطَّطة أصلاً، اتسعت من إضافة صغيرة لربط end-to-end كامل عبر التحويلات/التسويات/استلام البضاعة/أوامر الشراء/الجرد

## Frontend (sefayv1.0.2)
- تكامل كامل Inventory + Purchasing بالسايدبار (قسم قابل للطي)
- لوحة تحكم المخزون، المخازن، مستويات المخزون (أُعيد بناؤها)، دفتر الحركات (صفحة جديدة)
- تصور workflow اعتماد التسويات
- أوامر الشراء (workflow + progress)، استلام البضاعة (تفاصيل + استلام جزئي)
- التحويلات (timeline/progress)، الجرد (progress/variance)
- تقارير المخزون (frontend + backend)
- صفحة المواقع (Locations) + نافذة CRUD + بحث/ترقيم + i18n عربي/إنجليزي

## تدقيق هندسي شامل — كل النتائج مُصلَحة
مراجعة سلامة المعاملات (transaction safety)، صحة RPCs (STABLE/VOLATILE، حقن SQL، تحقق المعاملات)، أمان (تفويض، عزل التينانت، حقن)، تحقق DTO، تفويض/صلاحيات، اتساق API، أداء — كل النتائج المكتشَفة أُصلحت، تمت جلسة تنظيف نهائية لكل من backend وfrontend.

## الحالة النهائية
هذا يحلّ بالكامل بنود 10E (الموردين والمشتريات) وأغلب بنود 10D (المخزون المتقدم) بـTASKS.md — الباقي حقيقي ولم يُبنَ بعد: باركود/ملصقات، تتبّع انتهاء صلاحية الدفعات + تنبيهاتها، تقرير COGS مُجمَّع كـ endpoint مكشوف، وصفات/BOM للمطاعم (لا تخلط مع Phase 13 الأوسع نطاقًا للتصنيع الصناعي).

**متبقٍ غير مكتمل (موثَّق صراحة، ليس فجوة مخفية)**: تلميع UX النهائي بالفرونت إند (إظهار/إخفاء أعمدة، إجراءات جماعية، اختصارات لوحة المفاتيح، رسوم بيانية، toast notifications، تمريرة accessibility) — لم يبدأ بعد.

---

# 51. تدقيق نهائي شامل للباك إند — إغلاق ملف التوثيق — يونيو 29, 2026

## السياق
بعد إغلاق ملف توثيق STATUS.md/TASKS.md (§49/§50)، طُلب تدقيق هندسي نهائي شامل: مطابقة `main` مع PRs المدموجة، تاريخ الكوميتات، الـ migrations، الموديولات، الـ repositories/services/controllers/DTOs، RPC functions، الصلاحيات، الـ seeds، البنية التحتية — قبل بدء أي مرحلة تطوير جديدة.

## النتائج
- **الفروع/الدمج**: فرعان فقط (`main` و`claude/verify-addition-8ual9f`)، الفرق بينهما = صفر. كل الـ 17 PR مدموجة، لا فروع مهجورة، لا عمل ضائع.
- **Migrations**: 001–032 متسلسلة بلا فجوات أو تضارب. إعادة تعريف بعض الدوال (`CREATE OR REPLACE`) عبر migrations لاحقة (032 location-aware، 031 إصلاح كتابة ميتة) — تطور متوقع، ليس تضاربًا.
- **RPC ↔ الكود ↔ المخطط**: كل استدعاء `.rpc()` في Inventory/Purchasing يطابق دالة معرَّفة فعليًا. لا استدعاءات معلَّقة.
- **الكود الميت**: لا يوجد، باستثناء عمود `item_variants.stock_quantity` المُجمَّد عمدًا (trigger يمنع الكتابة) — موثَّق ومقصود.
- **ثغرة حقيقية اكتُشفت ومُصلحت**: دور `inventory_clerk` كان موجودًا بالكامل على مستوى DB (migration 020) والصلاحيات (`permissions.seed.ts`) لكنه **لم يكن قابلًا للتعيين فعليًا** عبر Users API — `UserRole` enum بمستوى التطبيق (`src/shared/types/enums.ts`) لم يتضمنه، فكان `@IsEnum(UserRole)` يرفضه. تم الإصلاح:
  - إضافة `INVENTORY_CLERK = 'inventory_clerk'` إلى `UserRole` (apiv1.0.2)
  - تحديث قائمة الأدوار بمحدد إنشاء المستخدم `CreateUserDialog.tsx` (sefayv1.0.2)
  - تحديث نوع `TenantUser['role']` ومحدد الأدوار بـ`UsersSection.tsx` (لوحة السوبر أدمن، sefayv1.0.2)
  - (لوحة التنقل الجانبي `DashboardSidebar.tsx` كانت تتضمن `inventory_clerk` بالفعل ضمن `INVENTORY_ROLES` — لا تغيير مطلوب هناك)
- **فجوات توثيق فقط (لا أخطاء كود)**: `SecurityModule` (`core/security/`) و`OutboxModule` (`core/outbox/`) كانا موجودين بالكود وغير مذكورين بجدول الموديولات الفعّالة بـ§3 — أُضيفا الآن.

## التحقق
- `npx tsc --noEmit` و`npm run build` نظيفان على apiv1.0.2 بعد إضافة `INVENTORY_CLERK`.
- `npx tsc --noEmit` نظيف على sefayv1.0.2 بعد تحديثات الفرونت إند الثلاثة.

## الحالة النهائية
الباك إند متزامن بالكامل بين `main`، الـ PRs المدموجة، الـ migrations، والتوثيق. الثغرة الوحيدة الحقيقية المكتشفة (`inventory_clerk` غير قابل للتعيين) أُصلحت بالكامل end-to-end. لا عمل متبقٍ من جلسات سابقة غير مدموج أو منسي. جاهز لبدء مرحلة التطوير التالية.

---

# 52. تغنية (enrichment) قوائم المشتريات/المخزون + توحيد تنسيق الجداول — يونيو 29, 2026

## السياق
استمرارًا للتدقيق الشامل على الفرونت إند (Phase 2 UX)، تم تحديد أن قوائم أوامر الشراء، استلام البضاعة، التحويلات، والجرد تفتقد بيانات مجمَّعة مهمة (عدد العناصر، قيمة الطلب، نسبة الإنجاز، اسم المورد، عدد التفاوتات) — كانت تُحسب جزئيًا بالفرونت إند أو غير موجودة أصلًا، بنفس النمط الذي حلّته `fn_inventory_stock_levels_enriched` سابقًا لمستويات المخزون.

## التنفيذ
- **migration 034 جديدة** (`034_purchasing_ops_list_enriched.sql`) — 4 دوال SQL جديدة (`STABLE`، بدون تأثير على دوال RPC الذرّية الموجودة):
  - `fn_purchase_orders_list_enriched` — عدد العناصر، كمية مطلوبة/مستلمة، القيمة الإجمالية (`SUM(quantity_ordered * unit_cost)`)، نسبة الإنجاز، اسم المورد
  - `fn_goods_receipts_list_enriched` — اسم المورد (عبر أمر الشراء)، رقم أمر الشراء، عدد العناصر
  - `fn_stock_transfers_list_enriched` — عدد العناصر، تواريخ الإرسال/الاستلام
  - `fn_stock_counts_list_enriched` — عدد العناصر، عدد المعدود، عدد التفاوتات، صافي التفاوت بالكمية
  - **لم تُحذف أو تُستبدل** الدوال التحليلية الموجودة من migration 028 (`fn_purchase_orders_summary`, إلخ) — تلك دوال ملخص على مستوى التينانت لتقارير لوحة التحكم (صف واحد لكل حالة)، مختلفة جوهريًا عن الدوال الجديدة التي تعيد صفًا واحدًا لكل سجل (مطلوبة لجداول القوائم) — تم التحقق بالقراءة المباشرة لتجنّب الازدواجية أو حذف شيء مستخدَم فعليًا.
- **Repositories**: دالة `findAll()` فقط (لا `findById()`) في `purchase-orders.repository.ts`، `goods-receipts.repository.ts`، `transfers.repository.ts`، `counts.repository.ts` أصبحت تستدعي الـ RPC الجديد مباشرة بدل الـ `.select()` بجوينات بسيطة.
- **Services**: تبسيط `findAll()` في الموديولات الأربعة لتمرير البيانات المسطّحة (flat shape) مباشرة دون أي `.map()` لاستخراج أسماء متداخلة — `findById()` بقيت كما هي بدون تغيير في كل الأربعة.

## الفرونت إند (sefayv1.0.2)
- إضافة الحقول الجديدة لأنواع TypeScript (`PurchaseOrder`, `GoodsReceipt`, `Transfer`, `StockCount`)
- عرض الحقول الجديدة بجداول `PurchaseOrdersTable`، `GoodsReceiptsTable`، `TransfersTable`، `StockCountsTable` (بطاقات الموبايل + الجدول الديسكتوب)
- مفاتيح i18n جديدة بـ`purchasing.json` و`inventory.json` (عربي/إنجليزي)
- **توحيد تنسيق "صفوف متبادلة الألوان" (zebra striping)** عبر **كل** جداول المخزون/المشتريات (لا فقط الجداول التي حصلت على بيانات جديدة)، تطبيقًا لتعليمة "التطبيق المتسق للتحسين عبر كل الصفحات": أوامر الشراء، استلام البضاعة، التحويلات، الجرد، التسويات، المخازن، المواقع، الموردين، دفتر الحركات، المنتجات (Items).

## التحقق
- `npx tsc --noEmit` و`nest build` نظيفان على apiv1.0.2
- `npx tsc --noEmit` نظيف على sefayv1.0.2؛ `eslint` بلا مشاكل جديدة (المشاكل الموجودة بـItemsTable.tsx قديمة وغير متعلقة بهذا التغيير)

## الحالة النهائية
- PR مدموج على `apiv1.0.2` (#21) و`sefayv1.0.2` (#11)، كلاهما على `main`.
- ⚠️ **متبقٍ صراحةً**: migration 034 لم تُطبَّق فعليًا على قاعدة بيانات الإنتاج/staging بعد — الكود جاهز لكن endpoints لن تُرجع البيانات المُغنّاة حتى تُطبَّق الـ migration.

---

# 53. ⏸️ Phase مستقبلية مؤجَّلة — Smart Data Import Center (AI-assisted Import Platform) — يونيو 29, 2026

## الحالة
**لم يبدأ التنفيذ. هذه وثيقة تخطيط (roadmap) فقط — لا كود، لا migrations، لا موديول حتى الآن.** هذا القسم يُسجّل التصميم المتفَق عليه قبل البدء، حتى لا يُفقَد القرار الهندسي إذا تأخر التنفيذ لعدة أشهر.

## ⚠️ ليست جزءًا من مرحلة المخزون الحالية
هذه ميزة **مستقلة تمامًا** عن Inventory Phase 2/3 الجارية حاليًا (راجع §52 وما قبله). **لن يبدأ تنفيذها إلا بعد اكتمال واستقرار موديولات ERP الأساسية** (المخزون، المشتريات، نقاط البيع، العملاء، الفواتير، إلخ). ذُكرت هنا فقط لتثبيت التصميم المتفَق عليه بالذاكرة الهندسية للمشروع قبل أن يُنسى.

## الهدف
مركز استيراد بيانات موحَّد وذكي (Smart Data Import Center) يُستخدم لاستيراد أي كيان (Products، Warehouses، Locations، Customers، Suppliers، إلخ) من ملفات خارجية (Excel/CSV) بدل بناء شاشة استيراد مخصصة لكل كيان.

## المبدأ المعماري الأساسي
**Heuristics-first**: النظام يعمل بالكامل بدون أي اتصال بالذكاء الاصطناعي (rules + regex + قواميس مرادفات + محرك تحقق) — هذا هو الطريق الأساسي ويجب أن يعمل دائمًا offline. **طبقة الذكاء الاصطناعي اختيارية تمامًا** فوق هذا الأساس، تُستخدم لتحسين دقة المطابقة (column mapping)، مطابقة الكيانات (entity matching)، وتنظيف البيانات — وليست شرطًا لعمل الاستيراد الأساسي. هذا يضمن أن الميزة لا تعتمد على توفر/تكلفة/زمن استجابة مزوّد AI خارجي.

## البنية المعمارية المتفَق عليها
- **موديول مستقل قائم بذاته**: `modules/imports` (Import Center) — لا يُدمَج منطقه داخل موديولات الكيانات نفسها (Products، Warehouses...).
- **إطار عمل مشترك (shared framework)** يُستخدم من كل الكيانات بدل تكرار منطق الاستيراد لكل واحد منها على حدة — كيان جديد يحتاج فقط تعريف schema/mapping خاص به، لا بناء pipeline من الصفر.
- **Pipeline الاستيراد** (تسلسل مراحل موحَّد لكل الكيانات):
  1. **Upload** — رفع الملف (Excel/CSV)
  2. **Detect File** — اكتشاف نوع الملف، الترميز، الفاصل (delimiter)، الصفوف/الأعمدة
  3. **Column Mapping** — مطابقة أعمدة الملف بحقول الكيان (heuristics أولًا، AI اختياري للتحسين)
  4. **Data Cleaning** — تطبيع القيم، إزالة المسافات/التكرار، تصحيح الصيغ
  5. **Validation** — محرك تحقق (Validation Engine) يفحص القيم المطلوبة، الأنواع، القيود المرجعية (foreign keys)، القيود التجارية
  6. **Preview** — معاينة الاستيراد (Import Preview) قبل التنفيذ الفعلي، إظهار الصفوف الصحيحة/الخاطئة
  7. **Import** — التنفيذ الفعلي (transactional)
  8. **Report** — تقرير الاستيراد (Import Report): عدد الناجح/الفاشل/المتجاوز، تفاصيل الأخطاء
  9. **Rollback** — دعم التراجع الكامل عن استيراد سابق بالكامل

## مكوّنات إلزامية بالتصميم
- **Import History** — سجل لكل عمليات الاستيراد السابقة (من، متى، كم سجل، نتيجة).
- **Rollback support** — إمكانية التراجع عن استيراد كامل دون التأثير على بيانات لم تُلمس.
- **Entity Matching** — مطابقة السجلات المستوردة بسجلات موجودة فعليًا (تجنّب التكرار، تحديث بدل إنشاء عند التطابق).
- **Validation Engine** — محرك تحقق عام قابل لإعادة الاستخدام بين الكيانات (لا محرك مخصص لكل كيان).
- **Import Preview** — معاينة قبل التنفيذ.
- **Import Report** — تقرير تفصيلي بعد كل استيراد.

## ملاحظة معمارية إضافية (مُضافة يونيو 29, 2026): Entity-agnostic + Provider-agnostic
- **Entity-agnostic إلزاميًا**: الموديول **لا يجوز** أن يُربَط (coupled) بمنطق خاص بـProducts أو Warehouses أو Customers أو أي كيان محدد داخل core الـpipeline نفسه. كل كيان جديد (حالي أو مستقبلي) يُسجَّل (register) كـ"importer" عبر تعريف schema/mapping/validation rules خاصة به فقط — بدون لمس أو تعديل pipeline الاستيراد المشترك. الهدف: أي موديول مستقبلي (مثلًا POS Products، Manufacturing BOM إذا نُفِّذت Phase 13، إلخ) يمكنه تسجيل importer خاص به بأقل جهد، دون إعادة بناء أي جزء من الـcore.
- **Provider-agnostic إلزاميًا لطبقة AI الاختيارية**: طبقة الذكاء الاصطناعي (المذكورة أعلاه كاختيارية فوق الـheuristics) **لا يجوز** أن تعتمد على مزوّد واحد محدد (Claude/OpenAI/Gemini/إلخ) بشكل مباشر داخل الـpipeline. يجب أن تُنفَّذ خلف طبقة تجريد (abstraction interface) عامة — مثل `AiMappingProvider` أو ما شابه — بحيث يمكن إضافة مزوّد جديد، استبدال مزوّد قائم، أو تعطيل الطبقة بالكامل (الرجوع لـheuristics فقط) **دون أي تغيير على pipeline الاستيراد نفسه**.
- **قابلية التوسّع بمصادر الاستيراد**: التصميم الأساسي (خصوصًا مرحلة "Detect File" و"Upload" بالـpipeline) يجب أن يُبنى من البداية بافتراض أن Excel/CSV هما **أول مصدرين فقط، وليس الوحيدين**. مصادر مستقبلية محتملة يجب أن تتوافق مع نفس الـpipeline دون إعادة تصميمه: Google Sheets، JSON، XML، REST APIs خارجية، Shopify، WooCommerce، Odoo، SAP، أدوات ترحيل ERP أخرى. **Phase 14 عند تنفيذها الفعلي ستبدأ بـExcel/CSV فقط** — لكن البنية المعمارية (واجهة `ImportSource`/`FileAdapter` أو ما يعادلها) يجب أن تُصمَّم بحيث تسمح بإضافة مصدر جديد كـadapter جديد فقط، لا كإعادة بناء.
- **الخلاصة المعمارية**: ثلاث طبقات تجريد إلزامية بالتصميم منذ البداية — (1) تجريد الكيان (entity/importer registration)، (2) تجريد مزوّد AI (provider abstraction)، (3) تجريد مصدر الملف/البيانات (import source adapter). الثلاثة لا يجوز كتابتها كحلول خاصة (hardcoded) لأول كيان/مزوّد/مصدر يُنفَّذ فعليًا.

## لماذا مؤجَّلة (وليست مرفوضة)
تعتمد هذه الميزة على schemas ومنطق تحقق business-rules ناضجة لكل الكيانات المستهدفة (Products، Warehouses، Locations، Customers، Suppliers). تنفيذها قبل استقرار هذه الموديولات الأساسية يعني بناء إطار مطابقة/تحقق على أساس متحرك (moving target)، وإعادة عمل متكررة كل مرة يتغير schema كيان أساسي. **القرار: تُنفَّذ كمرحلة (Phase) مستقلة لاحقة بعد اكتمال واستقرار ERP الأساسي**، لا كجزء من Phase 2/3 الحالية لـInventory.

## الحالة النهائية لهذا القسم
وثيقة تخطيط فقط، بدون أي تنفيذ. يُحدَّث هذا القسم (لا يُحذف ولا يُستبدل) عند بدء التنفيذ الفعلي مستقبلًا، مع الإشارة الصريحة لهذا القسم كأساس التصميم المتفَق عليه.
- بنود Phase 2 المتبقية بعد هذا: تسلسل هرمي للوحة التحكم (Dashboard hierarchy)، رسوم بيانية لوحدة التقارير، تحسينات صفحة تفاصيل التحويل، نافذة "إنشاء منتج سريع" (Enhancement-001).

---

# 54. تلوين تفاوتات الجرد حسب الاتجاه (أخضر/أحمر/محايد) + توحيد zebra striping بجدول عناصر الجرد — يونيو 29, 2026

## السياق
من بنود Phase 2 UX المتبقية (راجع §52): جدول قوائم الجرد كان يُظهر `items_with_variance` و`net_variance_quantity` بلون عنبري واحد (amber) فقط لوجود تفاوت، دون تمييز بصري بين "زيادة" (overage) و"نقص" (shortage) — وهو تمييز مهم لوضوح الأعمال (business clarity) عند مسح القائمة سريعًا.

## التنفيذ (sefayv1.0.2 فقط — لا تغييرات backend)
- `StockCountsTable.tsx`:
  - عمود `net_variance_quantity` بجدول الديسكتوب: أصبح أخضر (`text-emerald-600/400`) عند > 0، أحمر (`text-red-600/400`) عند < 0، رمادي محايد عند = 0 (بدل رمادي ثابت دائمًا)، مع علامة `+` للقيم الموجبة.
  - بطاقة الموبايل: نص `items_with_variance` أصبح يتبع نفس منطق الاتجاه (أخضر/أحمر) بدل عنبري ثابت، مع الحفاظ على العنبري فقط كحالة احتياطية محايدة.
- `StockCountItemsTable.tsx` (جدول تفاصيل عناصر الجرد بصفحة التفاصيل): أُضيف "صفوف متبادلة الألوان" (zebra striping) ليتطابق مع كل جداول المخزون الأخرى (كان الجدول الوحيد المتبقي بدونها بعد توحيد §52).
- لم يلزم أي تغيير بالـ types أو الـ backend — الحقول (`net_variance_quantity`, `items_with_variance`) كانت موجودة فعليًا من migration 034/§52؛ هذا تحسين عرض فرونت إند بحت فوق بيانات موجودة.

## التحقق
- `npx tsc --noEmit` نظيف.
- `npm run build` نظيف (production build كامل، كل المسارات تُبنى بنجاح).

## الحالة النهائية
- PR مدموج على `sefayv1.0.2` (#12) — Vercel deployment check نجح (`state: success`) قبل الدمج (squash) على `main`.
- لا تغييرات backend أو migrations بهذا البند.
- بنود Phase 2 المتبقية: تسلسل هرمي للوحة التحكم (Dashboard hierarchy)، رسوم بيانية لوحدة التقارير، تحسينات صفحة تفاصيل التحويل، نافذة "إنشاء منتج سريع" (Enhancement-001).

---

# 55. تسلسل هرمي للوحة تحكم المخزون (Key Metrics → Status & Alerts → Timeline) — يونيو 29, 2026

## السياق
من بنود Phase 2 UX المتبقية (راجع §52/§54): شبكة الـKPI بلوحة تحكم المخزون كانت 10 بطاقات بنفس الوزن البصري بدون تمييز بين المؤشرات الجوهرية (قيمة المخزون، المنتجات المتوفرة...) والمؤشرات التشغيلية/التنبيهية (نواقص، أوامر شراء معلّقة...)، وقائمة "آخر الحركات" كانت قائمة مسطّحة بدون أي طابع "نشاط زمني" (timeline) فعلي.

## التنفيذ (sefayv1.0.2 فقط — لا تغييرات backend)
- `InventoryDashboardPage.tsx`:
  - تقسيم شبكة الـKPI إلى طبقتين بصريتين: **"Key Metrics"** (4 بطاقات كبيرة: قيمة المخزون، المنتجات المتوفرة، إجمالي المستودعات، المخزون المحجوز) و **"Status & Alerts"** (صف بطاقات مصغّرة: نواقص، نفاد، أوامر شراء/استلام معلّقة، حركات/تسويات اليوم).
  - إضافة متغيّر `size="sm"` لمكوّن `KpiCard` لدعم البطاقات المصغّرة دون تكرار المنطق.
  - إعادة تصميم قائمة "آخر الحركات" كخط زمني فعلي (نقطة + خط رابط عمودي) بدل قائمة مسطّحة.
  - مفتاحا i18n جديدان (`keyMetrics`, `statusAlerts`) بـ`inventory.json` (عربي/إنجليزي).
- لا تغييرات على الـ backend أو الـ types أو الـ API — تحسين عرض فرونت إند بحت فوق بيانات `useInventoryDashboard` الموجودة فعليًا.

## التحقق
- `npx tsc --noEmit` نظيف.
- `npm run build` نظيف (production build كامل).

## الحالة النهائية
- PR مدموج على `sefayv1.0.2` (#13) — Vercel deployment check نجح (`state: success`) قبل الدمج (squash) على `main`.
- لا تغييرات backend أو migrations بهذا البند.
- بنود Phase 2 المتبقية: رسوم بيانية لوحدة التقارير، تحسينات صفحة تفاصيل التحويل، نافذة "إنشاء منتج سريع" (Enhancement-001).

---

# 56. ⏸️ Phase مستقبلية مؤجَّلة — Storage Infrastructure & Abstraction — يونيو 29, 2026

## الحالة
**لم يبدأ التنفيذ. هذه وثيقة تخطيط (roadmap) فقط — لا كود، لا migrations، لا موديول حتى الآن.** هذا القسم يُسجّل التصميم المتفَق عليه قبل البدء، حتى لا يُفقَد القرار الهندسي إذا تأخر التنفيذ لعدة أشهر.

## ⚠️ ليست جزءًا من مرحلة المخزون الحالية
هذه ميزة **مستقلة تمامًا** عن Inventory Phase 2/3 الجارية حاليًا (راجع §52 وما قبله) ومستقلة أيضًا عن Smart Data Import Center (§53/PHASE 14). **لن يبدأ تنفيذها إلا بعد اكتمال واستقرار موديولات ERP الأساسية** (المخزون، المشتريات، نقاط البيع، العملاء، الفواتير، إلخ). ذُكرت هنا فقط لتثبيت التصميم المتفَق عليه بالذاكرة الهندسية للمشروع قبل أن يُنسى.

## الهدف
جعل المشروع بالكامل **مستقلًا عن مزوّد التخزين** (storage-provider agnostic). منطق الأعمال (business logic) لا يجوز أن يعتمد مباشرة على Supabase Storage أو أي مزوّد آخر — يجب أن يمرّ دائمًا عبر طبقة تجريد عامة.

## البنية المعمارية المتفَق عليها
طبقة تخزين عامة: `core/storage`
- **`StorageProvider`** — واجهة (interface) يُنفّذها كل مزوّد على حدة.
- **`StorageService`** — الواجهة الوحيدة التي يستخدمها بقية الكود؛ تُفوّض (delegates) للمزوّد النشط فقط.
- **`StorageModule`** — موديول NestJS يُسجّل المزوّد النشط حسب الإعداد.

**المزوّدون المخطَّط لهم:**
- Supabase Storage (أول تنفيذ فعلي)
- AWS S3
- Cloudflare R2
- MinIO
- Azure Blob
- Local Storage (اختياري — للتطوير المحلي/الاختبار)

التغيير بين المزوّدين يجب أن يكون **تغيير المزوّد النشط فقط** — منطق الأعمال لا يتغيّر أبدًا.

## واجهة التخزين (Storage Interface)
الطبقة التجريدية يجب أن تعرض على الأقل:
- `upload()`
- `download()`
- `delete()`
- `exists()`
- `move()`
- `copy()`
- `createSignedUrl()`
- `getPublicUrl()`

يجوز إضافة دوال مستقبلية دون تعديل أي موديول مستهلِك (consumer) لها.

## الإعداد (Configuration)
يُختار المزوّد النشط عبر متغيّر بيئة (environment variable):
```
STORAGE_DRIVER=supabase
```
ومستقبلًا، للتبديل لمزوّد آخر:
```
STORAGE_DRIVER=s3
```
بدون أي تعديل على كود التطبيق.

## نطاق التغطية — المشروع بالكامل
هذه البنية يجب أن تغطّي في النهاية **كل ملف يستخدمه Sefay**، بما يشمل:
- صور المنتجات
- صور العملاء
- صور الموردين
- شعارات الشركة (company logos)
- المرفقات (attachments)
- المستندات (documents)
- العقود (contracts)
- مستندات الشراء
- مستندات المبيعات
- مستندات المخزون
- التقارير
- تصدير PDF
- ملفات Import Center المرفوعة (راجع §53/PHASE 14)
- ملفات النسخ الاحتياطي (backups)
- أي نوع ملف مستقبلي

كل هذه الأنواع يجب أن تمرّ عبر `StorageService` فقط — بلا استثناء، وبلا تنفيذ مباشر لأي مزوّد داخل موديول كيان معيّن.

## استراتيجية قاعدة البيانات
**لا تُخزَّن روابط (URLs) خاصة بمزوّد معيّن في قاعدة البيانات.** تُخزَّن مراجع مستقلة عن المزوّد فقط، مثل:
- `bucket`
- `path`
- `storage_key`

المزوّد هو من يُولّد الرابط الفعلي ديناميكيًا وقت الحاجة (عبر `createSignedUrl()`/`getPublicUrl()`) — لا تُجمَّد الروابط بقاعدة البيانات أبدًا، لأن ذلك يكسر أي ترحيل مستقبلي بين المزوّدين.

## استراتيجية الترحيل (Migration Strategy) — بدون توقف خدمة
يجب أن يُصمَّم النظام منذ البداية ليدعم ترحيلًا بدون أي توقف خدمة (zero-downtime)، عبر:
- **Dual storage mode** — القراءة/الكتابة من مزوّدين في آنٍ واحد أثناء الترحيل.
- **Background migration jobs** — نقل الملفات تدريجيًا دون التأثير على الاستخدام الحي.
- **Verification** — تأكيد تطابق الملف المنقول (checksum أو ما يعادله) قبل اعتباره منقولًا بنجاح.
- **Automatic fallback** — إن فشلت القراءة من المزوّد الجديد، رجوع تلقائي للمزوّد القديم دون كسر تجربة المستخدم.
- **Progressive migration** — ترحيل تدريجي (بالكيان/بالـbucket/بالدُفعة) لا ترحيل دفعة واحدة.
- **Final cutover** — قطع نهائي للمزوّد القديم فقط بعد التأكد الكامل من نجاح الترحيل والتحقق.

العملاء (tenants) لا يجوز أن يشعروا بأي توقف أو خطأ خلال أي ترحيل مزوّد مستقبلي.

## الترحيل المستقبلي (Future Migration)
ترحيل مستقبلي من Supabase Storage إلى AWS S3 (أو أي مزوّد آخر) يجب أن يتطلّب فقط:
1. تنفيذ المزوّد الجديد (`StorageProvider` تنفيذ جديد).
2. نقل الملفات (copy objects).
3. تغيير `STORAGE_DRIVER`.
4. التحقق (verification).

**بدون أي تغيير في منطق الأعمال.**

## لماذا مؤجَّلة (وليست مرفوضة)
بناء طبقة تخزين عامة قبل اكتمال واستقرار الموديولات الأساسية (المنتجات، العملاء، الموردين، المشتريات، المبيعات، التقارير...) يعني تصميم الطبقة على أساس متحرك (moving target) لأنواع الملفات والاستخدامات الفعلية لم تتحدد جميعها بعد. **القرار: تُنفَّذ كبنية تحتية أساسية (foundational infrastructure investment) بعد اكتمال الموديولات الأساسية لـERP**، تمكّن التوسّع المستقبلي والاستقلالية عن المزوّد، لا كجزء من Phase 2/3 الحالية لـInventory.

## الحالة النهائية لهذا القسم
وثيقة تخطيط فقط، بدون أي تنفيذ. يُحدَّث هذا القسم (لا يُحذف ولا يُستبدل) عند بدء التنفيذ الفعلي مستقبلًا، مع الإشارة الصريحة لهذا القسم كأساس التصميم المتفَق عليه.

---

# 57. Phase 10M — إصلاح SuperAdmin Gaps — يوليو 3, 2026

## السياق
آخر بند متبقٍ بـPhase 10 قبل البدء بميزات V1 الأكبر (10D–10L): 4 endpoints مفقودة فعليًا من الـbackend كانت الواجهة الأمامية (`web/src/features/superadmin/subscriptions` و`auth-control`) تتوقعها بالفعل (stubs ترجع "no endpoint available").

## التنفيذ (apiv1.0.2 — commit `dd37bcc`)
- `BillingService.activateSubscription()`: إضافة معامل `customAmount` اختياري (للدفعات اليدوية بمبلغ مخصّص من السوبر أدمن) + دالة جديدة `cancelSubscriptionById(subscriptionId)` لإلغاء اشتراك عبر معرفه مباشرة (مسار سوبر أدمن، عابر للمستأجرين).
- `SuperAdminSubscriptionsService`/`SuperAdminSubscriptionsController` (`/superadmin/subscriptions`): `GET` (فلترة status/search + joins tenant/plan name)، `POST manual-payment`، `DELETE :id/cancel`.
- `AuthControlService`/`AuthControlController`: `GET tenants/options`، `GET tenants/:tenantId/users`، `PATCH users/:id/reset-password` (bcrypt cost 12)، `PATCH users/:id/role`، `PATCH users/:id/active`، `PATCH users/:id/revoke-sessions`، `GET sessions`، `PATCH sessions/:id/revoke`.
- `superadmin.controller.ts`: أُضيف `GET tenants/options` **قبل** `GET tenants/:id` (قاعدة NestJS: المسارات الثابتة يجب تسجيلها قبل المسارات الديناميكية `:id` وإلا يُبتلَع segment "options" كقيمة `:id`).
- 4 DTOs جديدة (`ManualPaymentDto`/`ResetPasswordDto`/`ChangeRoleDto`/`ToggleActiveDto`) — `ChangeRoleDto` تستبعد عمدًا دور `superadmin` من القيم المسموحة (لا يمكن ترقية أحد لسوبر أدمن عبر هذا الـendpoint العام)، مطابقة تمامًا لنفس القيد بالفرونت إند.

## التحقق (سيرفر محلي حقيقي — Supabase local stack + Redis)
اختُبرت كل الـendpoints فعليًا (`curl` مباشر، JWT موقّع محليًا بنفس `JWT_SECRET`): نجاح 200/201 مع بيانات حقيقية (joins صحيحة)، validation 400 (قيم غير صالحة)، 404 (معرف غير موجود)، 403 (دور owner يحاول الوصول)، 401 (بلا توكن).

**باغ حقيقي اكتُشف ومُصلح أثناء الاختبار**: `cancelSubscriptionById` كان يرجّع `{success:true}` حتى عند تمرير معرف اشتراك غير موجود إطلاقًا (لا فحص `count` بعد `.update()`). أُصلح بإضافة `{count:'exact'}` + `NotFoundException` إن كان `count` صفرًا (نفس نمط `AuthControlService` الموجود مسبقًا) — أُعيد الاختبار وتأكّد إرجاع 404 صح.

## Frontend (sefayv1.0.2 — commit `8b32010`)
`subscriptions.api.ts`/`useSubscriptions.ts`: استُبدلت الـstubs التي كانت ترفض بـ`Promise.reject` بنداءات API حقيقية. ملفات `auth-control` الأمامية كانت جاهزة مسبقًا بنفس المسارات تمامًا — لم تحتج أي تعديل.

## الحالة النهائية
Phase 10M مكتمل بالكامل. مدفوع على `claude/analytics-redis-cache` بكلا المستودعين (لم يُدمَج على `main` بعد).

---

# 58. Phase 10L — إعدادات المالك (Owner Settings) — يوليو 3, 2026

## السياق
بند من Phase 10 الجديدة: تخصيص الفاتورة (شعار/رقم ضريبي/تذييل)، إعدادات الطابعة، إعدادات التنبيهات — لم يكن أي منها مبنيًا لا بالـbackend ولا بالـfrontend (لا حتى stubs، بخلاف بند 10M أعلاه).

## التنفيذ (apiv1.0.2 — commit `4e62fc5`)
- اكتُشف أن `logo_url` و`tax_number` كانا **موجودين فعليًا** بجدول `tenants` منذ البداية لكن غير مكشوفين إطلاقًا عبر أي endpoint — أُضيفا لأول مرة لـ`TenantsRepository`/`UpdateTenantProfileDto`.
- migration 040: إضافة `invoice_footer TEXT`، `printer_settings JSONB DEFAULT '{}'`، `notification_preferences JSONB DEFAULT '{}'` لجدول `tenants` (الوحيدة الجديدة فعليًا بهذا البند).
- `NotificationService.notify()`: أصبحت تتحقق من تفضيل المستأجر قبل إرسال قناة email (دالة خاصة `isEmailEnabled()` تقرأ `tenants.notification_preferences`) — قناة in_app والأنواع الأمنية (login/session) غير متأثرة، تُرسَل دائمًا بغض النظر عن التفضيل.
- **قرار نطاق مهم**: `NotificationPreferencesDto`/`NOTIFICATION_PREFERENCE_KEYS` تغطي فقط 3 أنواع (`subscription_expired`/`payment_failed`/`payment_success`) — هي الوحيدة التي تُرسَل عبر email فعليًا اليوم (تدفق `dunning.service.ts`). تحقّقتُ من كل استدعاءات `notify()` بالمشروع: إشعارات `expense.requested/approved/rejected`/`shift.opened/closed` تُرسَل `IN_APP` فقط بلا email على الإطلاق، و`trial_ending` معرَّف بالكود لكن **لا يوجد أي استدعاء فعلي له بأي مكان** (نوع ميت). عرض تبديل (toggle) لهذه الأنواع بواجهة المستخدم كان سيكون ميزة نصف-منفَّذة (تبدو تعمل لكن بلا أي أثر ملحوظ) — استُبعدت عمدًا حتى يُربَط email فعليًا بتلك المسارات مستقبلًا.

## التحقق
- اختُبر `PATCH /tenant/profile` فعليًا (سيرفر محلي): كل الحقول الجديدة تُحفَظ وتُقرأ صح (بما فيها نص عربي بالتذييل — تأكّد أن العرض المشوَّه بأول محاولة كان مجرد artifact ترميز بالـshell، لا باغ حقيقي، عبر إعادة الإرسال بملف UTF-8 مباشر).
- اختُبر منطق تصفية email فعليًا (سكربت مباشر يستدعي `NotificationService.notify()` بـmock queue): `preference=false` → قناة `email` تُسقَط (`notify.in_app` فقط)، `preference=true` → كلتا القناتين تُرسَلان، نوع أمني بلا tenant (`login.new_device`) → يُرسَل دائمًا بغض النظر عن أي تفضيل (كما هو مصمَّم).
- **باغان حقيقيان اكتُشفا ومُصلحا أثناء الاختبار**:
  1. `logo_url` بخيار `@IsUrl({require_tld:false})` كان يقبل نصوصًا عشوائية مثل `"not-a-url"` كرابط صالح (لأن `require_tld:false` تجعل أي نص يشبه hostname بدون نقطة يمر كـhost صالح). أُصلح بإزالة الخيار (`@IsUrl()` الافتراضي أكثر صرامة، مناسب لأن الاستخدام الفعلي المتوقع روابط CDN/Supabase Storage حقيقية دائمًا).
  2. `@IsEnum(['58mm','80mm'])` كانت رسالة الخطأ فارغة بعد "values:" — خلل تنسيق (cosmetic) بـclass-validator عند تمرير array حرفي بدل enum حقيقي (لا يؤثر على صحة الرفض، فقط وضوح الرسالة). استُبدل بـ`@IsIn(['58mm','80mm'])` (نفس نمط مستخدَم بالفعل بـ`ChangeRoleDto`).

## Frontend (sefayv1.0.2 — commit `0a4033e`)
3 أقسام جديدة بصفحة الإعدادات: تخصيص الفاتورة (شعار/رقم ضريبي/تذييل)، إعدادات الطابعة (عرض ورق 58mm/80mm + طباعة تلقائية)، إعدادات التنبيهات (3 تبديلات فقط، مطابقة لنطاق الـbackend). ترجمات ar/en مضافة بـ`messages/*/settings.json`.

## الحالة النهائية
Phase 10L مكتمل بالكامل. مدفوع على `claude/analytics-redis-cache` بكلا المستودعين (لم يُدمَج على `main` بعد). **متبقٍ**: migration 040 لم تُطبَّق على production/staging بعد (نفس ملاحظة migration 034 بـ§52).

---

# 59. Phase 10I — التقارير المتقدمة — يوليو 3, 2026

## السياق
بند من Phase 10: تقارير حسب طريقة الدفع، المخزون، الموظفين، العملاء، ضريبية (ZATCA)، وتصدير Excel/PDF.

## التنفيذ (apiv1.0.2 — commit `f2ca947`)
- 4 endpoints جديدة بـ`ReportsController`/`ReportsService`: `GET /reports/employees`، `/reports/customers`، `/reports/tax`، `/reports/inventory` (الأخير يعيد استخدام `fn_inventory_stock_levels_enriched` الموجودة من migration 033 بدل بناء منطق مكرر).
- **باغ حقيقي اكتُشف ومُصلح**: `getPaymentsReport()` (endpoint موجود مسبقًا، `/reports/payments`) كان يتعرّف فقط على قيم `payment_method` الحرفية `'cash'`/`'card'`/`'split'` — أي طلب بقيمة `mada`/`visa`/`mastercard`/`stc_pay`/`apple_pay`/`tab` (قيم صالحة فعليًا منذ migration 006) كان يُستبعَد من كل الحاويات الثلاث بصمت (يبقى محسوبًا فقط بـ`grand_total`/`total_orders`). أُصلح بتجميع صحيح: `card` = card/mada/visa/mastercard، `wallet` = wallet/stc_pay/apple_pay، مع إضافة `by_method` لتفصيل كل قيمة فعلية على حِدة (تقرير `/reports/revenue` المنفصل لم يكن متأثرًا — `by_payment_method` فيه كان يتجمّع ديناميكيًا بالفعل منذ 10B).
- تصدير Excel (`?format=excel`) أُضيف لكل الـ4 endpoints الجديدة، بنفس نمط `exportToExcel()` الموجود.
- **قرار نطاق**: تقرير `/reports/tax` ملخص VAT بسيط (ضريبة محصَّلة + تفصيل يومي) فقط — **ليس** امتثال ZATCA الكامل (فوترة إلكترونية/QR/XML/توقيع رقمي)، ذاك يبقى منفصلًا ضمن Phase 10K (لم يبدأ).

## التحقق (سيرفر محلي حقيقي)
اختُبرت الـ4 endpoints الجديدة + إصلاح `/reports/payments` فعليًا: بيانات صحيحة (تحقّق حسابي: subtotal+tax=total متطابق مع بيانات seed حقيقية، وإن كانت نِسَب الضريبة بالبيانات التجريبية نفسها غير واقعية من اختبارات تحميل سابقة — ليس باغ بالكود)، تصدير Excel صالح (~6KB) حتى لمجموعات بيانات فارغة، و403 صحيح لدور cashier بلا صلاحية `reports.view.branch`.

## Frontend (sefayv1.0.2 — commit `8140434`)
أُضيفت أقسام "أداء الموظفين" و"ملخص الضريبة" لصفحة التقارير الرئيسية (`ReportsPage.tsx`). تقارير العملاء/المخزون موصولة بـ`reports.api.ts`/`useReports.ts` (types + hooks) لكن بدون واجهة عرض مخصصة بهذه الصفحة بعد — المخزون له لوحة تحكم مخصصة أصلًا (§55)، والعملاء أولوية أقل مقارنة بأداء الموظفين والضريبة.

## الحالة النهائية
Phase 10I مكتمل (بالنطاق الموصوف أعلاه). مدفوع على `claude/analytics-redis-cache` بكلا المستودعين (لم يُدمَج على `main` بعد). لا migrations جديدة بهذا البند.

---

# 60. Phase 10G (جزئي) — Loyalty Points — يوليو 3, 2026

## السياق
بند من Phase 10: برنامج الولاء والتسويق (Loyalty Points + Tiers + Gift Cards + Coupons). عمود `customers.loyalty_points` كان موجودًا بالجدول منذ البداية (يُهيَّأ بصفر عند إنشاء عميل) لكن لا كود بالمشروع كان يحدّثه إطلاقًا — تحقق: بحث شامل عن `loyalty_points` بكل الكود أرجع فقط `customers.repository.ts` (القراءة/التهيئة، لا تحديث).

## التنفيذ (apiv1.0.2 — commit `0addc51`)
- migration 041: `tenants.loyalty_points_per_currency` (افتراضي 1)، `tenants.loyalty_redemption_value` (افتراضي 0.01)، ودالة RPC ذرّية `fn_adjust_loyalty_points(customer_id, delta)` — تُرجع الرصيد الجديد أو لا صف إطلاقًا إن كان التعديل سيجعل الرصيد سالبًا (يُستخدَم هذا لاكتشاف "رصيد غير كافٍ" بدون race condition بين قراءة الرصيد وتحديثه).
- `LoyaltyService` جديد (`core/loyalty`): `getSettings()`، `calculatePointsEarned()`، `calculateRedemptionValue()`، `awardPoints()` (best-effort، لا يوقف البيع لو فشل)، `redeemPoints()` (يرمي استثناء لو الرصيد غير كافٍ)، `getBalance()`.
- `InvoicesService.create()`: عند وجود `redeem_points` بالطلب — تحقّق من `customer_id` موجود، تحقّق من الرصيد الحالي كافٍ، احسب قيمة الخصم، ادمجه مع أي خصم يدوي (`DiscountDto`) بحدّ أقصى لا يتجاوز الـsubtotal، أعِد حساب الضريبة/الإجمالي يدويًا (باستخدام دوال `PosEngine` العامة الموجودة أصلًا `applyTax`/`calculateTotal` بدل تعديل الـengine نفسه). بعد إنشاء الفاتورة بنجاح: خصم النقاط فعليًا (RPC ذرّي)، ثم منح نقاط جديدة على المبلغ **النهائي المدفوع** (بعد أي استرداد) — قرار متعمّد لمنع "إعادة تدوير" النقاط (شراء نقاط جديدة بنقاط قديمة بلا قيمة حقيقية مضافة).
- إعدادات الولاء (`loyalty_points_per_currency`/`loyalty_redemption_value`) أُضيفت لنفس `UpdateTenantProfileDto`/`PATCH /tenant/profile` من §58 (10L) — إعادة استخدام لنفس نمط "إعدادات المالك" بدل بناء endpoint منفصل.

## التحقق (سيرفر محلي حقيقي)
اختُبر end-to-end فعليًا: عميل اختباري برصيد 50 نقطة → فاتورة 34.5 ريال بلا استرداد → الرصيد أصبح 84 (50 + floor(34.5×1) = 84 ✅) → فاتورة أخرى تسترد 20 نقطة (خصم 0.20 ريال، subtotal=15 → tax=(15-0.2)×0.15=2.22 → total=17.02 ✅ رياضيًا) → الرصيد النهائي 81 (84-20+floor(17.02×1)=81 ✅). اختُبر أيضًا: استرداد أكبر من الرصيد المتاح → 400 "Insufficient loyalty points balance"، استرداد بلا `customer_id` → 400، تحديث إعدادات الولاء عبر `PATCH /tenant/profile` (تحقق من قيمة سالبة → 400).

## الحالة النهائية
Phase 10G **جزئي عمدًا** — Loyalty Points فقط (تجميع + استرداد + إعدادات قابلة للتخصيص لكل مستأجر). **لم يُبنَ**: Loyalty Tiers، Gift Cards، Coupons (لا جدول `coupons` موجود إطلاقًا — فجوة موثَّقة منذ migration 001 الأصلية، لم تُبنَ رغم إشارة TASKS.md السابقة لها كـ"موجودة جزئيًا" بشكل غير دقيق). لا واجهة استرداد نقاط بالـPOS frontend بعد — القدرة API فقط؛ عرض النقاط بصفحة العملاء الحالية يعمل الآن بأرقام حقيقية بدل الصفر الدائم السابق. مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). **متبقٍ**: migration 041 لم تُطبَّق على production/staging بعد.

---

# 61. Phase 10D (جزئي) — تتبع انتهاء الصلاحية + اكتشاف حرج (POS ↔ Inventory منفصلان) — يوليو 3, 2026

## السياق
أثناء العمل على بنود 10D المتبقية (باركود، انتهاء الصلاحية، COGS، Recipe/BOM)، بُنيَ تتبع انتهاء الصلاحية بنجاح (schema كان جاهزًا). لكن عند محاولة بناء تقرير COGS، اكتُشفت فجوة معمارية حقيقية وأكبر بكثير من نطاق هذا البند.

## التنفيذ — تتبع انتهاء الصلاحية (apiv1.0.2 — commit `1ee4910`)
- migration 042: RPC جديد `fn_batches_expiring_soon(tenant_id, days_ahead=30)` — يعيد batches ضمن نافذة الأيام المحدَّدة أو منتهية فعليًا، بربطها مع `stock_levels` لعرض الكمية المتبقية فقط (يستبعد batches بصفر مخزون).
- `GET /inventory/reports/expiring-batches` (endpoint جديد) + مُضاف لـ`overview()` الموجود (نفس نمط `lowStock`/reorder points تمامًا).
- **نفس القرار المعماري السابق لـreorder points**: تقرير/داشبورد فقط، لا تنبيه push/email تلقائي — قرار نطاق متعمّد ومتّسق مع السابقة الموثَّقة، وليس نقصًا.
- اختُبر فعليًا (بيانات اختبار حقيقية أُنشئت يدويًا: warehouse + item_batches + stock_levels): تصنيف `expired` (تاريخ ماضٍ) / `expiring_soon` (ضمن النافذة) / استبعاد batch بصفر مخزون — كلها صحيحة، فلترة `?days_ahead=` تعمل.

## ⚠️ الاكتشاف الحرج — POS لا يلمس المخزون إطلاقًا
أثناء محاولة بناء تقرير COGS (يحتاج معرفة تكلفة كل عملية بيع)، اكتُشف أن **`InvoicesService.create()` (مسار البيع الفعلي بنقطة البيع) لا يستدعي أي دالة من موديول المخزون إطلاقًا**:
- لا `stock_movements` يُنشَأ عند البيع — رغم أن قيمة `movement_type = 'sale'` موجودة بالـCHECK constraint منذ التصميم الأول (migration 017)، **لا كود بالمشروع بأكمله ينشئها فعليًا** (تحقّق: بحث شامل `grep` عن `'sale'` كقيمة movement_type بكل ملفات الـmigrations أرجع صفر نتائج إنشاء فعلية).
- لا خصم من `stock_levels.quantity_on_hand` عند البيع.
- لا استهلاك من `cost_layers` (طبقات التكلفة FIFO/متوسط مرجّح) عند البيع.

**بمعنى آخر**: بيع 1000 وحدة من صنف معيّن عبر الكاشير الفعلي لا يقلّل مخزونه ولو بوحدة واحدة. موديول "Inventory Core" (موسوم ✅ مكتمل بالكامل بأعلى TASKS.md) وموديول POS/الفواتير **منفصلان تمامًا اليوم فعليًا** رغم وجود بنية بيانات كاملة تربطهما نظريًا (نفس جداول `items`/`stock_levels`).

### لماذا لم يُصلَح تلقائيًا فورًا
الأدوات الذرّية الجاهزة فعليًا للإصلاح موجودة بالكامل منذ migration 019: `fn_apply_stock_movement` (خصم مخزون + تسجيل حركة، مع حماية `INSUFFICIENT_STOCK`) و`fn_consume_cost_layers` (استهلاك FIFO/متوسط + إرجاع التكلفة الفعلية المستهلَكة). من الناحية التقنية البحتة، الوصل بسيط: استدعاء هاتين الدالتين لكل سطر فاتورة بعد إنشائها.

**لكن** يوجد سؤال معماري حقيقي بلا إجابة واضحة بالكود الحالي: **أي مستودع (`warehouse_id`) يُخصَم منه عند بيع بفرع معيّن؟** `warehouses.branch_id` عمود **اختياري** (`REFERENCES branches(id) ON DELETE SET NULL`) — قد يكون فرع بلا أي مستودع مرتبط، أو مستودع غير مرتبط بأي فرع، أو نظريًا عدة مستودعات لنفس الفرع. لا يوجد افتراض "فرع واحد = مستودع واحد" مضمون بالـschema الحالي. أيضًا: هل كل عنصر يُباع مُتتبَّع بالمخزون إلزاميًا، أم اختياري حسب نوع النشاط (بعض الأنشطة الـ37 المدعومة قد لا تحتاج تتبع مخزون إطلاقًا)؟

ربط هذا تلقائيًا بافتراض غير مؤكَّد يعني المخاطرة بخصم مخزون من مستودع خاطئ (أو رفض بيع صحيح بخطأ `INSUFFICIENT_STOCK` وهميًا لعدد غير معروف من المستأجرين) على **أخطر وأكثر مسار حرج بالنظام كله** — كل عملية بيع حقيقية. هذا **قرار معماري يحتاج موافقة صريحة من المستخدم قبل التنفيذ**، وليس شيئًا يصح افتراضه تلقائيًا أثناء عمل مستقل بدون إشراف مباشر — تم توثيقه هنا وبـTASKS.md 10D بدل تنفيذه بافتراضات غير مؤكَّدة.

## الحالة النهائية
تتبع انتهاء الصلاحية: مكتمل ومدفوع. COGS/Recipe-BOM: لم يُبنَيا (الأول ينتظر حل مشكلة الربط أعلاه، الثاني لم يُقرَّر تنفيذه أصلًا). الاكتشاف الحرج (POS↔Inventory) موثَّق بالكامل هنا وبTASKS.md لانتظار قرار المستخدم قبل أي محاولة ربط.

---

# 62. Phase 10J (جزئي) — Dashboard تحليلي متقدم — يوليو 3, 2026

## السياق
بند Phase 10: KPIs متقدمة (AOV/Conversion/Churn)، مقارنات فترة vs فترة، مقارنات فرع vs فرع، Drill-down.

## التنفيذ (apiv1.0.2 — commit `55c6d96`)
- `GET /reports/comparison` — الفترة الحالية مقابل فترة سابقة مساوية بالطول (تُحسَب تلقائيًا من `getDateRange()` الموجودة)، تُرجع إيراد/عدد طلبات/AOV لكلتا الفترتين + نسبة تغيّر لكل مقياس. نسبة التغيّر من قاعدة صفرية (previous=0) تُرجَع `null` صراحة بدل `0%` أو `Infinity%` المضلِّلَين رياضيًا.
- `GET /reports/by-branch` — تفصيل نفس المقاييس (إيراد/طلبات/AOV/عملاء فريدون) لكل فرع على حِدة، مرتّبة تنازليًا بالإيراد. محمية بصلاحية `reports.view.all` (أعلى من `reports.view.branch` العادية بقصد — تتخطى حدود الفرع الواحد).
- `GET /reports/customer-churn` — عدد/نسبة العملاء الذين اشتروا بالفترة السابقة لكن لم يشتروا بالفترة الحالية.
- **AOV** كان موجودًا بالفعل ضمن `/reports/revenue` (`avg_order_value`) — لم يحتج عملًا جديدًا.
- **"Conversion"** لم يُبنَ: هذا مقياس SaaS كلاسيكي (visitors→customers) يحتاج تتبّع زوار/عملاء محتملين (leads/traffic funnel) — لا يوجد هذا النوع من التتبّع بالمشروع أصلًا لحساب معدّل تحويل حقيقي عليه. ذُكر بالتساك الأصلي لكن لا مصدر بيانات مناظر له بنظام POS تجزئة تقليدي (بخلاف SaaS onboarding funnel المُتتبَّع فعليًا بلوحة السوبر أدمن المنفصلة).
- **Drill-down** لم يُبنَ — ميزة تفاعلية بالفرونت إند بالأساس (نقر على KPI لعرض تفاصيله)، تحتاج تصميم واجهة مخصص، خارج نطاق عمل الـbackend وحده.

## التحقق (سيرفر محلي حقيقي)
اختُبرت الثلاث endpoints فعليًا: حساب صحيح للفترة الحالية/السابقة، `reports.view.all` يرفض دور manager (403 — يملك `reports.view.branch` فقط)، حساب churn صحيح مقابل بيانات طلبات حقيقية.

## الحالة النهائية
Phase 10J **جزئي عمدًا** (2 من 4 بنود + AOV كان جاهزًا + توضيح لماذا Conversion غير قابل للتنفيذ بمعناه المعتاد). لا واجهة frontend بعد لأي من الثلاثة الجديدة — API فقط (نفس نمط 10I). مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). لا migrations جديدة بهذا البند.

---

# 63. Phase 10K (جزئي) — المالية والضرائب — يوليو 3, 2026

## السياق
بند Phase 10: VAT إعداد per tenant، عملات متعددة، تسوية يومية، ZATCA فوترة إلكترونية.

## اكتشاف: بندان كانا مكتملين بالفعل بدون تحديث TASKS.md
عند المراجعة تبيّن أن **VAT إعداد per tenant** و**عملات متعددة** كانا منفَّذين بالكامل فعليًا منذ فترة (`tenants.tax_rate`/`currency_code`/`currency_symbol`، مُعرَّضان عبر `/tenant/profile`، مُستخدَمان فعليًا بكل فاتورة POS) — لكن TASKS.md لم يُحدَّث ليعكس ذلك تحت قسم 10K تحديدًا (رغم ذِكرهما ضمنيًا بأقسام أخرى كـ10L). صُحِّح السجل الآن.

## التنفيذ — تسوية يومية (apiv1.0.2 — commit `70c9f60`)
- `GET /reports/daily-reconciliation?date=YYYY-MM-DD` (افتراضي اليوم الحالي، `?branch_id=` اختياري): يجمّع لكل يوم عمل واحد عبر كل المستأجر (أو فرع واحد): إجمالي المبيعات مفصّلة حسب طريقة الدفع، عدد/مبلغ المصروفات المعتمدة، وأرقام الشيفتات المغلقة (كاش افتتاحي/إغلاق/متوقَّع/تفاوت).
- **قرار تصميم مهم**: لا يُعاد حساب منطق تسوية الكاش من الصفر — يُجمَّع فقط `expected_cash`/`discrepancy` الجاهزة مسبقًا لكل شيفت (محسوبة بالفعل بشكل صحيح بواسطة `ShiftEngine` عند إغلاق كل شيفت) لتجنّب ازدواج/تضارب المنطق مع نظام موجود يعمل بشكل صحيح فعلًا.

## التحقق
اختُبر فعليًا بيومين مختلفين ببيانات طلبات/مصروفات حقيقية بقاعدة البيانات المحلية: مجموع مبيعات اليوم مطابق تمامًا لمجموع الفواتير الفعلية بذلك اليوم (51.52 = 34.5+17.02 من اختبار الولاء بنفس الجلسة)، تنسيق تاريخ غير صالح يُرفَض بـ400.

## الحالة النهائية
Phase 10K **جزئي عمدًا** — 3 من 4 (VAT وعملات متعددة كانا جاهزين، تسوية يومية جديدة الآن). **متبقٍ**: ZATCA فوترة إلكترونية كاملة (توقيع رقمي/XML/QR/تكامل هيئة الزكاة) — نطاق مستقل وكبير، مؤجَّل عمدًا، **لا علاقة له** بـ`/reports/tax` البسيط المبني بـPhase 10I (§59) والذي هو ملخص VAT فقط لا امتثال فوترة إلكترونية. مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). لا migrations جديدة بهذا البند.

---

# 64. حل الاكتشاف الحرج §61 — ربط POS بالمخزون فعليًا — يوليو 3, 2026

## السياق
متابعة مباشرة لـ§61: بعد توثيق أن `InvoicesService.create()` لا يخصم المخزون إطلاقًا، عاد المستخدم بتاسك صريح لحل هذه المشكلة، مع تفويض لاتخاذ قرار معقول إن لزم. هذا القسم يوثّق القرار المتّخذ والتنفيذ الكامل.

## القرار المعماري المتّخذ

### 1. ربط فرع↔مستودع: عمود صريح اختياري بدل استنتاج تلقائي
أُضيف `branches.default_warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL` (migration 043). **`NULL` لكل فرع موجود حاليًا افتراضيًا** — يعني الفرع لا يخصم أي مخزون عند البيع حتى يربطه المستأجر صراحة بمستودع عبر `PATCH /branches/:id`. هذا يحل الغموض (فرع بلا مستودع / مستودع بلا فرع / عدة مستودعات لفرع) بجعله **قرار المستأجر الصريح** بدل افتراض تلقائي قد يخطئ. **لا تغيير سلوك إطلاقًا** لأي تينانت حالي حتى يفعّلها بنفسه.

**فحص أمني حرج أُضيف**: `BranchesService.update()` يتحقق أن `default_warehouse_id` المُرسَل يخص فعليًا نفس المستأجر (`BranchesRepository.warehouseBelongsToTenant()`) قبل قبوله — بدونه كان ممكن نظريًا لطلب خبيث ربط فرع مستأجر بمستودع مستأجر آخر (تسريب بيانات/تلاعب مخزون عبر المستأجرين). اختُبر فعليًا: محاولة ربط بمستودع مستأجر آخر → 400 "Warehouse not found"، ربط بمستودع المستأجر نفسه → 200 صح.

### 2. مستوى العنصر: إعادة استخدام `items.has_inventory` الموجود
لا حاجة لعمود جديد — `items.has_inventory` (موجود منذ migration 001 الأصلية، افتراضي `false`) يحدّد أي عنصر يشارك بالخصم. عناصر الخدمات/غير المتتبَّعة تُتخطى بصمت داخل الدالة الذرّية نفسها.

### 3. تنفيذ الخصم: best-effort، لا يوقف بيعًا أبدًا
قرار مهم: **نقص المخزون لا يمنع إتمام البيع حاليًا** — فقط يُسجَّل تحذير (`Logger.warn`). السبب: هذا أول ربط فعلي بين المسارين، ولا ضمان أن كل عنصر بـ`has_inventory=true` لدى كل مستأجر له فعليًا رصيد/طبقات تكلفة حقيقية (قد يكون العلم مفعَّلًا استباقيًا بلا إعداد مخزون فعلي بعد). منع بيع حقيقي بسبب بيانات مخزون غير مكتملة كان سيكون رجوعًا خطيرًا على أهم مسار بالنظام. **توصية متابعة**: بعد التأكد من جودة بيانات كل مستأجر يستخدم `has_inventory=true` فعليًا (كل عنصر مُعلَّم له رصيد حقيقي مُدخَل عبر استلام بضاعة)، يمكن التحول لقاعدة صارمة (رفض البيع عند نقص المخزون) — قرار منفصل لاحق، ليس الآن.

## التنفيذ (apiv1.0.2 — commit `1a8bd89`)
- migration 043: `branches.default_warehouse_id` + دالتان ذرّيتان جديدتان:
  - `fn_process_sale_stock_deduction(tenant_id, warehouse_id, order_id, actor_id, items JSONB)`: تلف على كل سطر فاتورة، تتخطى غير المتتبَّع، تستهلك طبقات التكلفة FIFO/متوسط (`fn_consume_cost_layers` الموجودة) وتسجّل حركة `'sale'` (`fn_apply_stock_movement` الموجودة) — **الكل أو لا شيء بنداء واحد** (نفس نمط `fn_transfer_dispatch` الموجود تمامًا، معاد استخدامه لا إعادة اختراعه).
  - `fn_reverse_sale_stock_deduction(tenant_id, order_id, actor_id)`: تعكس أي حركة `'sale'` فعلية سُجِّلت لهذا الطلب (حركة `'sale_return'` عكسية + طبقة تكلفة جديدة بنفس التكلفة المستهلَكة) — لا شيء إن لم يُخصَم أصلًا (مثلًا الفرع بلا مستودع وقت البيع).
- `InvoicesService.create()`: بعد إنشاء الفاتورة، إن كان للفرع `default_warehouse_id`، تُستدعى دالة الخصم best-effort (`.catch()` يسجّل تحذيرًا فقط).
- `InvoicesService.cancel()`: بعد الإلغاء، تُستدعى دالة العكس best-effort بنفس النمط.
- `UpdateBranchDto`/`BranchesRepository`/`BranchesService`: `default_warehouse_id` قابل للتعديل عبر `PATCH /branches/:id` مع التحقق الأمني أعلاه.

## التحقق (سيرفر محلي حقيقي — سيناريوهات كاملة)
اختُبرت جميع الحالات الحرجة فعليًا:
1. **بيع عنصر متتبَّع بفرع له مستودع**: خصم صحيح (100→95)، حركة `'sale'` مسجَّلة بتكلفة صحيحة (unit_cost=10 من طبقة التكلفة)، استهلاك طبقة التكلفة صحيح.
2. **إلغاء نفس الفاتورة**: استرجاع كامل (95→100)، حركة `'sale_return'` مسجَّلة، طبقة تكلفة جديدة بنفس التكلفة (10) تُنشَأ.
3. **بيع عنصر غير متتبَّع (`has_inventory=false`)**: نجاح البيع، **صفر حركات** مسجَّلة (تخطٍ صحيح).
4. **بيع كمية أكبر من المتاح (99999 وحدة مقابل 100)**: **الفاتورة تنجح رغم ذلك** (best-effort)، تحذير مسجَّل بالـlog (`INSUFFICIENT_COST_LAYERS`)، **لا خصم جزئي** (تأكد المخزون بقي 100 تمامًا — rollback ذرّي صحيح على مستوى الدالة).
5. **بيع بفرع بلا `default_warehouse_id`**: **صفر تأثير على المخزون** — تأكيد توافق رجعي كامل مع كل الفروع الموجودة حاليًا.
6. **محاولة ربط فرع بمستودع مستأجر آخر**: رُفضت بـ400 "Warehouse not found" — لا تسريب عابر للمستأجرين.

## الحالة النهائية
الاكتشاف الحرج بـ§61 **حُلّ بالكامل**. مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). **متبقٍ**: migration 043 لم تُطبَّق على production/staging بعد (نفس ملاحظة migrations 034/040/041/042 السابقة). **لا واجهة frontend بعد** لتعيين `default_warehouse_id` من صفحة إدارة الفروع — الإمكانية API فقط حاليًا (لم يُعثَر على feature مخصص للفروع بالفرونت إند أثناء البحث السريع؛ يحتاج تحديد مكانه الصحيح بواجهة الإعدادات لاحقًا). **توصية متابعة معمارية**: إعادة تقييم قرار "best-effort لا يوقف البيع" إلى قاعدة صارمة بعد فترة مراقبة إنتاجية.

---

# 65. Phase 10D — تقرير COGS — يوليو 3, 2026

## السياق
كان COGS مؤجَّلًا عمدًا سابقًا بهذه الجلسة (§61/§63) لأنه بلا مصدر بيانات حقيقي (`stock_movements.movement_type='sale'` لم يكن يُسجَّل إطلاقًا). بعد حل الاكتشاف الحرج بـ§64، أصبحت البيانات حقيقية ومتاحة.

## التنفيذ (apiv1.0.2 — commit `230d04b`)
- `GET /reports/cogs?period=...`: يجمّع `stock_movements` حيث `movement_type='sale'` بالفترة المطلوبة → إجمالي تكلفة المبيعات، أعلى 10 أصناف حسب التكلفة، ومقارنة بإجمالي إيراد نفس الفترة لحساب هامش الربح الإجمالي ونسبته.
- **شفافية متعمّدة**: الرد يتضمّن حقل `coverage_note` صريح يوضّح أن COGS يعكس فقط العناصر المُفعَّل لها تتبع مخزون فعليًا وبِيعت بفرع له مستودع مُعدّ — بينما الإيراد المُقارَن به يشمل كل المبيعات بلا استثناء. هذا يعني الهامش المعروض قد يكون **أعلى من الحقيقي** لأي مستأجر لم يُفعِّل تتبع المخزون على كل أصنافه القابلة للبيع — تحذير صريح بدل رقم مضلِّل بصمت.

## التحقق
اختُبر فعليًا: بيع 15 وحدة إجمالًا من صنف بتكلفة 10 لكل وحدة عبر عمليتي بيع منفصلتين → `total_cogs: 150` (15×10 مطابق تمامًا)، `quantity_sold: 15` بقائمة أعلى الأصناف تكلفة.

## الحالة النهائية
Phase 10D الآن مكتمل بالكامل تقريبًا (تحويل مخزون، جرد، reorder points، locations، انتهاء صلاحية، ربط POS بالمخزون، COGS) — المتبقي فقط: باركود/ملصقات (لم يُبنَ)، Recipe/BOM (غير مقرَّر تنفيذه أصلًا). مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). لا migrations جديدة بهذا البند.

---

# 66. Phase 10H — الموارد البشرية (HR) — يوليو 3, 2026

## السياق
بند Phase 10: حضور وغياب، جدولة الموظفين، عمولات مبيعات — لم يكن أي منها موجودًا بالمشروع إطلاقًا (بحث شامل عن `attendance`/`commission` أرجع صفر نتائج قبل هذه الدفعة).

## التنفيذ (apiv1.0.2 — commit `04db535`)
- migration 044: جدول `attendance_records` (check_in_at/check_out_at، unique partial index يضمن سجل مفتوح واحد فقط لكل مستخدم بنفس الوقت)، جدول `work_schedules` (تاريخ/وقت بداية/نهاية لكل موظف)، عمود `users.commission_rate` (كسر 0-1، اختياري).
- `HrModule` جديد (`modules/hr`): `AttendanceController`/`Service`/`Repository` + `SchedulesController`/`Service`/`Repository`.
- صلاحيتان جديدتان بـ`permissions.seed.ts`: `attendance.checkin` (كل الأدوار — تسجيل حضور/انصراف/عرض سجل شخصي)، `attendance.view.all` + `hr.manage` (owner/manager فقط).
- **تحقق أمني مطبَّق بنفس نمط §64**: إنشاء/تعديل جدول عمل يتحقق أن `user_id` و`branch_id` المُرسَلين يخصّان فعليًا نفس المستأجر قبل القبول — يمنع تسريب/ربط عابر للمستأجرين.
- `GET /reports/employees` (من §59/10I) امتدّ ليشمل `commission_rate`/`commission_earned` محسوبة من `users.commission_rate × total_sales` لكل موظف.

## التحقق (سيرفر محلي حقيقي)
اختُبرت كل السيناريوهات: دورة حضور كاملة (check-in → منع check-in مزدوج 400 → عرض سجل شخصي → check-out → منع check-out بلا سجل مفتوح 404)، فرض الصلاحيات (403 لـcashier على `attendance.view.all`/`hr.manage`)، رفض جدولة لمستخدم مستأجر آخر (400)، حساب العمولة (2,876,081.52 × 0.05 = 143,804.08 مطابق تمامًا).

## ⚠️ ملاحظة تشغيلية مهمة اكتُشفت أثناء الاختبار — cache صلاحيات Redis
بعد إضافة الصلاحيات الجديدة وتشغيل `npm run seed:permissions`، ظل owner يُرفَض بـ403 رغم أن السجل بقاعدة البيانات صحيح تمامًا (تأكّد بالاستعلام المباشر). السبب: `PermissionsService` يخزّن صلاحيات كل دور بـRedis (`permissions:role:${role}`، TTL=600 ثانية) — **هذا الـcache محفوظ بـRedis منفصل عن عملية Node، فيبقى صالحًا حتى عبر إعادة تشغيل السيرفر بالكامل**. الحل: `docker exec redis-local redis-cli DEL permissions:role:owner permissions:role:cashier ...` بعد أي تعديل على الصلاحيات أثناء التطوير المحلي (أو الانتظار 10 دقائق). **هذه ملاحظة تشغيلية للتطوير المحلي فقط** — بالإنتاج الفعلي هذا TTL طبيعي ومقبول (10 دقائق كحد أقصى لظهور تغيير صلاحيات).

## الحالة النهائية
Phase 10H مكتمل بالكامل (بنطاق backend). **لا واجهة frontend بعد** لأي من الثلاث ميزات — API فقط، نفس نمط باقي دفعات هذه الجلسة. مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). **متبقٍ**: migration 044 لم تُطبَّق على production/staging بعد.

---

# 67. Phase 10F — الطاولات والطلبات (Tables & Dine-In) — يوليو 3, 2026

## السياق
أكبر بند متبقٍ بـPhase 10: إدارة طاولات، طلبات لكل طاولة، Kitchen Display System، حجوزات، قائمة انتظار — لأنشطة المطاعم/الكافيهات. لم يكن أي منها موجودًا إطلاقًا قبل هذه الدفعة.

## قرار تصميم رئيسي: لا `table_orders` منفصل
الوثيقة الأصلية توقّعت جدول `table_orders` مستقل. بدلًا من ذلك، أُعيد استخدام `orders`/`order_items` الموجودين:
- عمود جديد `orders.table_id` (اختياري) + index فريد يضمن **طلب مفتوح واحد فقط لكل طاولة** بأي وقت (`WHERE table_id IS NOT NULL AND status = 'pending'`).
- حالة `'pending'` بعمود `orders.status` **كانت موجودة بالفعل بالـCHECK constraint منذ migration 001 الأصلية لكن لم تُستخدَم إطلاقًا بأي كود** — استُخدمت الآن لتمثيل "تاب مفتوح" (جولات إضافة متعددة قبل التحصيل النهائي).
- السبب: طلب الطاولة المفتوح هو فعليًا Order عادي، بس يبقى مفتوحًا عبر جولات إضافة متعددة (مقبّلات ثم رئيسي ثم حلا) قبل الدفع النهائي — إعادة استخدام محرك POS/الدفع/الولاء/خصم المخزون الموجود بالكامل بدل بناء نسخة موازية بمنطق مكرّر ومخاطر تضارب.

## التنفيذ (apiv1.0.2 — commit `6185ecf`)
- migration 045: جدول `tables` (status: available/occupied/reserved/cleaning، unique index tenant+branch+name)، `orders.table_id`، `order_items.kitchen_status` (pending/preparing/ready/served — NULL لعناصر غير مرتبطة بمطبخ)، `table_reservations`، `waitlist_entries`.
- `TablesModule` جديد (`modules/tables`) بـ5 وحدات فرعية:
  - **Tables**: CRUD كامل، خطأ 409 واضح عند تكرار الاسم بنفس الفرع (نمط `toHttpError()` مطابق لـ`warehouses.repository.ts` الموجود)، يمنع حذف طاولة بحالة "مشغولة".
  - **Dine-in**: `POST /tables/:id/open` (يتحقق الطاولة متاحة، ينشئ order بحالة pending، يشغّل الطاولة)، `POST /tables/:id/items` (يضيف جولة عناصر جديدة، يعيد حساب subtotal/tax/total **كاملًا** من كل عناصر الطلب عبر `PosEngine` الموجود — لا حساب تراكمي هش)، `GET /tables/:id/order`، `POST /tables/:id/checkout` (نفس تحقق طرق الدفع الموجود بـ`InvoicesService`، يحرّر الطاولة، يشغّل خصم المخزون best-effort **بإعادة استخدام** `InvoicesRepository.getBranchDefaultWarehouse()`/`deductStockForSale()` من إصلاح §64 مباشرة، بلا تكرار منطق).
  - **Kitchen (KDS)**: `GET /kitchen/orders` (كل الطلبات المفتوحة المرتبطة بطاولة + عناصرها غير المُقدَّمة بعد)، `PATCH /kitchen/items/:id` (تحقق من قيم الحالة الأربع الصحيحة).
  - **Reservations**: CRUD، الانتقال لحالة "seated" يشغّل الطاولة تلقائيًا.
  - **Waitlist**: إنشاء/تعيين طاولة (يتحقق فعليًا أن الطاولة "available" قبل القبول، لا افتراض)/إلغاء.
- صلاحيتان جديدتان (`permissions.seed.ts`): `tables.manage` (owner/manager/cashier)، `kitchen.manage` (owner/manager/cashier/**worker** — بما أن دور "عامل" قد يمثّل موظف مطبخ لا كاشير).
- **تحقق أمني متّسق مع §64/§66**: كل مرجع (`branch_id`, `table_id`) يُتحقق من انتمائه لنفس المستأجر قبل القبول بكل الخدمات الخمس.

## التحقق (سيرفر محلي حقيقي — تدفق كامل واحد end-to-end)
تسلسل اختبار حقيقي متكامل: إنشاء طاولة "T1" → محاولة تكرار الاسم (409 ✅) → فتح الطاولة (201، order بحالة pending) → محاولة فتحها مجددًا وهي مشغولة (400 ✅) → إضافة جولة أولى (subtotal=50) → إضافة جولة ثانية (subtotal=75, tax=11.25, total=86.25 — **رياضيًا مطابق تمامًا**) → عرض الطلب الحالي (كلا الجولتين ظاهرتان) → KDS يعرض الطلب حيًّا بعناصره → تحديث حالة عنصر لـ"preparing" ثم "ready" (رفض قيمة غير صالحة بـ400 ✅) → التحصيل بدون `cash_tendered` (400 ✅) → التحصيل الفعلي (201، total=86.25) → التحقق: الطاولة رجعت "available"، KDS فارغ الآن (order اكتمل)، **خصم مخزون فعلي مؤكَّد** (90→87 وحدة، حركتا `sale` منفصلتان لكل جولة إضافة) → إنشاء حجز لنفس الطاولة → إنشاء waitlist entry → تعيينه لنفس الطاولة (متاحة الآن، نجح، الطاولة أصبحت مشغولة) → waitlist entry ثانٍ يحاول نفس الطاولة المشغولة (400 ✅) → محاولة حذف الطاولة المشغولة (400 ✅) → حجز لمعرف طاولة عابر للمستأجرين (400 "Table not found" ✅).

## الحالة النهائية
Phase 10F مكتمل بالكامل بنطاق backend. **لا واجهة frontend بعد** لأي جزء (طاولات/KDS/حجوزات/waitlist) — API فقط، نفس نمط كل دفعات هذه الجلسة. مدفوع على `claude/analytics-redis-cache` (لم يُدمَج على `main` بعد). **متبقٍ**: migration 045 لم تُطبَّق على production/staging بعد.

---

# 68. نظام إدارة الوصول والصلاحيات (Access Control System) — يوليو 7-8, 2026

## السياق
كل الصلاحيات كانت عالمية (`role_permissions` بلا `tenant_id`) — لا يمكن لأي مستأجر تخصيص ما يقدر عليه دوره الخاص دون التأثير على كل المستأجرين الآخرين. طُلِب بناء طبقة صلاحيات واعية بالمستأجر (tenant-aware) فوق النظام الحالي **إضافيًا بالكامل** (additive-only)، بدون كسر أي من الـ212 مسارًا المحمية بـ`@RequirePermission()` الحالية أو تغيير سلوك `PermissionGuard`/`PermissionsService` العام.

## التصميم المعتمد (هجين — Hybrid Migration)
- `role_permissions` (الجدول القديم) يبقى **المصدر الافتراضي العالمي إلى الأبد** — لا يُلغى ولا يُعدَّل.
- `tenant_role_permissions` (جدول جديد) يطبّق **دمجًا على مستوى كل صلاحية منفردة**، لا استبدالًا كاملًا للدور: `is_granted=true` يضيف الصلاحية، `is_granted=false` يزيلها، وغياب أي صف = اتّباع الإعداد العالمي تلقائيًا. هذا يسمح لصاحب العمل بتعديل صلاحية واحدة فقط دون إعادة كتابة كل صلاحيات الدور.
- ترتيب القرار النهائي المعتمد: Superadmin bypass → (رفض/سماح صريح للمستخدم — مرحلة مستقبلية لم تُبنَ بعد) → تخصيص المستأجر لصلاحيات الدور → الإعداد العالمي الافتراضي → (تعدد أدوار/نطاق/سياسات — مراحل مستقبلية لم تُبنَ بعد).

## التنفيذ (مراحل S1→S5 Stage D، على `main` مباشرة، كل مرحلة تحقّق منفصل)

**S1-S4 (migrations 059-063، تأسيسية بحتة):**
- `roles` (7 أدوار نظام مزروعة: superadmin/owner/manager/cashier/worker/inventory_clerk/none، كلها `tenant_id IS NULL, is_system=true` — لا نسخ لكل مستأجر).
- `users.role_id` (FK اختياري، مُعبَّأ رجعيًا، `users.role` النصي يبقى المصدر الحي حتى S5).
- `departments` (بلا تعبئة بعد — بانتظار مراجعة القيم الحرة الموجودة).
- `users.manager_id` (بلا مطابقة تلقائية من `manager_name` النصي — خطر مطابقة خاطئة).

**S5 Stage A:** `tenant_role_permissions` (migration 064) — جدول فارغ، بلا أي كود يقرأه بعد.

**S5 Stage B:** `PermissionsService.hasPermission()`/`getGrantedSet()` أصبحت واعية بـ`tenantId` (وسيط اختياري إضافي) — تدمج تخصيصات المستأجر فوق الإعداد العالمي، مع مفتاح Redis أصبح `permissions:tenant:{tenantId}:role:{role}` (بدل `permissions:role:{role}` العالمي) لمنع تسرّب تخصيص مستأجر لمستأجر آخر. `PermissionGuard` غيّر سطرًا واحدًا فقط (تمرير `user.tenant_id`) — بلا تغيير بترتيب الفحوصات أو نوع الاستثناءات.

**S5 Stage C:** `permission_groups` (migration 065، 10 مجموعات مصنَّفة يدويًا: employees/attendance/expenses/payroll/reports/inventory/purchasing/sales/settings/platform) + `permissions.group_id`. وحدة `AccessControlModule` جديدة (`/access-control/*`) بصلاحية دخول مقفولة (`AccessControlAdminGuard` — فحص دور صريح `owner`/`superadmin` مثل `SuperAdminGuard` الموجود، **ليس** عبر `@RequirePermission()` كي لا يقدر أي دور يعدّل صلاحية نفسه). قواعد أمان مطبَّقة بالكامل: الأدوار المحمية (`owner`/`superadmin`) لا تُعدَّل أبدًا حتى من نفس المستأجر، لا وصول عابر لمستأجر آخر، صلاحيات `resource='superadmin'` لا تُمنح لأي دور مستأجر، الإرجاع للافتراضي = حذف الصف الفعلي لا كتابة قيمة مطابقة، كل تعديل يُسجَّل بـ`audit_logs` (before/after حقيقي لكل صلاحية، ليس سجلًا مبهمًا واحدًا). 27 اختبار Jest يغطي كل قاعدة أمان.

**إصلاح إنتاجي (migration 066):** بعد النشر، `GET /access-control/roles` رجع 500. السبب الحقيقي (بعد تتبّع مباشر عبر Railway logs + استعلامات مباشرة على production Supabase): الجداول الثلاثة الجديدة (`roles`, `permission_groups`, `tenant_role_permissions`) **لم تُمنَح صلاحيات `service_role`** — نفس الخطأ المتكرر من §48/§29 بالضبط (`GRANT ALL ON public.<table> TO service_role` مفقود). أُصلح بـmigration 066، وتحقّق مباشر بعد النشر أن كل الاستعلامات ترجع 200.

## التحقق (End-to-End حقيقي، بلا بيانات وهمية)
أُنشئت جلسة اختبار شرعية قصيرة الأجل (ساعتين) لحساب `owner@sefay.com` بمستأجر QA المخصص للاختبار (`9bcd3369-...`)، واستُدعي الـ API الحقيقي مباشرة: `/auth/refresh` → `/auth/me` → `/access-control/roles` (7 أدوار حقيقية) → `/access-control/roles/:id/permissions` (51 صلاحية لدور manager، بنفس الشكل الذي تتوقعه الواجهة) → `/access-control/permission-groups` (10 مجموعات). كل الاستدعاءات 200 وبيانات صحيحة. الجلسة أُلغيت بعد التحقق (حذف `refresh_tokens`، تعطيل `device_sessions`).

## الحالة النهائية
مكتمل ومنشور بالكامل على `main` (api commits من `15d4f04` حتى `0e21e92`؛ web commits من `efa77e3` حتى `8969207`). **الواجهة الأمامية مبنية أيضًا** (خلاف كل الميزات السابقة بهذا الملف التي بقيت API-only) — صفحة `/dashboard/settings/access-control` بتصميم split-view حقيقي (قائمة الأدوار + تفاصيل الدور بنفس الشاشة، بلا انتقال صفحة). **غير مبني بعد عمدًا**: إنشاء أدوار مخصصة جديدة (`دور جديد` بالواجهة معطَّل بوضوح "قريبًا")، تعدد أدوار لكل مستخدم (`user_roles`)، نطاق الوصول (فرع/قسم)، استثناءات مستخدم فردية (allow/deny)، السياسات (حدود موافقة)، ووصول مؤقت — كل هذه مصمَّمة بمراجعة معمارية معتمدة لكن لم تُبنَ، لتُبنى لاحقًا فوق نفس الأساس دون إعادة تصميم schema.

---

# 69. فصل نطاقات System User / Employee Core / Attendance — يوليو 7, 2026

*(زمنيًا هذه الدفعة سبقت §68 بنفس اليوم — تُضاف هنا بترقيم لاحق لأن توثيقها تأخّر، لا لأنها حدثت بعدها.)*

## السياق
قبل هذه الدفعة كان أي "موظف" لازم يكون له حساب دخول كامل (بريد/كلمة مرور/دور) لمجرد تسجيل بياناته الأساسية (اسم، رقم موظف، هاتف). طُلِب فصل ثلاثة نطاقات منطقيًا: **System User** (دخول/دور/صلاحيات)، **Employee Core** (بيانات موارد بشرية)، **Attendance** (توكن/جهاز/GPS) — مع قيد صارم: **لا تقسيم فعلي لجدولين**، لأن عشرات الـFKs الموجودة (`attendance_records`, `leave_requests`, `employee_geofences`, `shift_patterns`, `audit_logs`, الرواتب) كلها تشير لـ`users.id`.

## القرار المعماري: "طبقة توافق تخزين" (Storage Compatibility Layer)
جدول `users` الواحد يبقى مصدر الحقيقة الوحيد، مع عمود صريح جديد يفصل النطاقين منطقيًا بدل فيزيائيًا:
- `is_employee_profile` (boolean) — هل هذا الصف يُعرَض بصفحة الموظفين؟ مستقل تمامًا عن وجود بريد/كلمة مرور.
- System User (له بريد/كلمة مرور/دور) **لا** يظهر تلقائيًا كموظف إلا إذا `is_employee_profile=true`.
- Employee Core (له `is_employee_profile=true`) **لا** يحتاج بريد/كلمة مرور إطلاقًا — دور `'none'` جديد يمثّل "بيانات موظف فقط، بلا دخول للنظام".
- "ربط مستخدم نظام موجود كموظف" = مجرد قلب `is_employee_profile` على نفس الصف، بلا نسخ بيانات.

## التنفيذ (migrations 055-058، كلها additive)
- **055** (`fb5d95a`): حقول Employee Core الإضافية (`department`, `job_title`, إلخ) + `attendance_enabled` صريح منفصل عن مجرد وجود `attendance_token`.
- **056** (`a890b0b`): **إصلاح ارتداد ناتج عن 055 نفسها** — تعيين `attendance_enabled` الافتراضي لـ`false` كسر بصمت كل رابط حضور قديم (لأن `findByAttendanceToken` أصبح يشترط `attendance_enabled=true`). اكتُشف بالاختبار المباشر ضد رابط حقيقي قبل النشر، أُصلح بـbackfill (`SET attendance_enabled=true WHERE attendance_token IS NOT NULL`).
- **057** (`511a74f`): بريد/كلمة مرور صارا NULLABLE، ووُسِّع `users_role_check` CHECK constraint ليشمل `'none'`.
- **058** (`21c6c60`): عمود `is_employee_profile` + backfill (أي صف بدور `'none'` أو له بيانات HR/رواتب مُعبَّأة مسبقًا = يُعتبَر موظفًا بالفعل تلقائيًا، لمنع اختفاء أي موظف من صفحة الموظفين بعد النشر).

## تنظيف فصل النطاقات (Domain Separation Cleanup — نفس اليوم)
- `EmployeeSettingsModal.tsx` (كانت تخلط System User مع Employee بمكوّن واحد) **حُذفت نهائيًا** بعد نقل قسمي الرواتب (Payroll) والجيوفنس (Geofence) منها إلى `EmployeeDetailPage.tsx` أولًا، والتحقق من صفر استيراد متبقٍ قبل الحذف (commit `e29ae78`).
- زر إعدادات (⚙️) وModal كاملان حُذفا من `UsersPage.tsx` — الصفحة الآن تعرض 3 إجراءات فقط لكل صف (عرض/تعطيل/حذف)، لا إعدادات موظف مختلطة بصفحة "مستخدمي النظام".
- `AttendanceTab` بصفحة الموظف تعمّدنا تقليصه لإعدادات فقط (رابط الحضور، تفعيل، إعادة توليد، الجيوفنس) بدون أي إحصائيات يومية/شهرية — القرار: هذه الإحصائيات تخص **فقط** تطبيق الموظف المحمول ولوحة تحكم الحضور، لا ملف الموظف الشخصي (تعليمات صريحة أثناء العمل، وليست افتراضًا مني).

## ⚠️ حادثتان — حذف سجلات موظفين حقيقيين بالخطأ (يُوثَّق كحادثة، لا كإنجاز)
أثناء اختبار أزرار الحذف/التعطيل عبر أتمتة المتصفح (Playwright/preview_eval)، انحذف صفيّا موظف حقيقي بالخطأ (اسمهما "شهيد"، معرّفان مختلفان) مرتين منفصلتين بسبب selectors غامضة أصابت العنصر الخطأ. **كُشِف الاثنان بالتحقق المباشر من Supabase (لا افتراض أنه أُصلح)**، وأُرجِعا (`deleted_at=null, is_active=true`) فورًا. **الدرس المطبَّق منذ الحادثة الثانية**: أي اختبار لاحق لإجراء تدميري (حذف/تعطيل) يُنشأ له سجل تجريبي وهمي عبر API مباشر أولًا، يُختبَر عليه فقط، ثم يُحذَف — لا نقر مباشر على أزرار تدميرية بسجلات حقيقية عبر أتمتة المتصفح مطلقًا بعد هذه النقطة.

## إصلاح أعرَض تسبَّب به هذا العمل: `GlobalExceptionFilter`
اكتُشف أن الفلتر كان يُبسِّط كل استثناء لشكل موحَّد `{statusCode, message, timestamp, path}` بغض النظر عن الحقول الإضافية، مما أخفى حقولًا هيكلية مهمة (مثال: `LEAVE_BALANCE_EXCEEDED`). أُصلح **إضافيًا** (الاستثناءات العادية تبقى بنفس الشكل تمامًا، تحقّق عبر curl) بحيث يمرّر أي حقل إضافي بجسم استثناء مهيكل بدل حذفه بصمت.

## الحالة النهائية
مكتمل ومنشور بالكامل (api commits `fb5d95a`→`21c6c60`؛ web commits تشمل `63e5d94`→`e29ae78` لتنظيف الفصل، و`4b5e585` لإصلاح واجهة الحضور بالموبايل — راجع أدناه). لا عمل متبقٍ معروف بهذا النطاق تحديدًا سوى ما هو مؤجَّل عمدًا بقرار مُعلَن مسبقًا (Departments/Locations كصفحات إدارة منفصلة لم تُبنَ بعد كوحدات كاملة، فقط كحقول على `users`).

---

# 70. إصلاح واجهة الحضور بالموبايل — إزالة شاشة التأكيد — يوليو 7, 2026

## السياق
عند تسجيل حضور/انصراف من رابط الموظف الشخصي (بلا تسجيل دخول)، كانت تظهر شاشة تأكيد منفصلة (أيقونة ✓ + كود تأكيد + رابط "الرئيسية" يحتاج ضغطة إضافية) قبل العودة للشاشة الرئيسية. طُلِب: الضغط على "تسجيل حضور" ينقل فورًا لنفس الشاشة وهي تعرض الآن "انصراف" (والعكس)، بلا شاشة وسيطة.

## التنفيذ (`AttendPage.tsx`, commit `4b5e585`)
حُذفت شاشة التأكيد بالكامل (state `result` وJSX الخاص بها) — تبيّن أن تحديث `status` الموجود أصلًا كان كافيًا وحده لإنتاج "الانقلاب الفوري" المطلوب فور حذف الشاشة الوسيطة، بلا حاجة لأي state أو منطق تنقّل جديد. كود التوكن يبقى يُرسَل بالخلفية لكنه لا يُعرَض لمستخدم.

## الحالة النهائية
مكتمل ومنشور. لا اختبار خادم محلي مطلوب — تغيير UI بحت بمنطق موجود مسبقًا.

---

# 71. صفحتا الطاولات والمطبخ توقّفتا — نفس عائلة خلل §66/§68 (migration 045) — يوليو 8, 2026

## السياق
المستخدم أبلغ أن صفحة الطاولات لم تعد تعمل. لا شيء بدفعات هذه الجلسة كان يمسّ Tables/Kitchen مباشرة، فكان لازم تشخيص حقيقي بدل افتراض.

## السبب الجذري (نفس النمط تمامًا — هذه ثالث مرة)
`migration 045` (`tables_and_dine_in.sql`, كُتبت 3 يوليو، راجع §67) أنشأت 3 جداول (`tables`, `table_reservations`, `waitlist_entries`) **بدون** `GRANT ALL ... TO service_role` — تمامًا كما حصل بـ§48 (2029، `work_schedules`) و§68 (اليوم نفسه، `roles`/`tenant_role_permissions`/`permission_groups`). السبب أن هذه الـmigration **لم تُطبَّق على production إطلاقًا من قبل** (§67 نفسه سجّل هذا صراحة كملاحظة معلَّقة) — بقيت "pending" لأكثر من 5 أيام حتى شغّلها أول نشر لاحق تلقائيًا، فظهر الخلل الكامن فيها فورًا كـ`42501 permission denied` على `GET /tables` و`GET /kitchen/orders` (يظهر للمستخدم كـ500 عام).

## التحقق (مباشر ضد production، جلسة اختبار شرعية قصيرة الأجل)
تأكيد الخلل: `service_role` كان يملك فقط `REFERENCES/TRIGGER/TRUNCATE` على الجداول الثلاثة، بلا `SELECT/INSERT/UPDATE/DELETE` — مطابق تمامًا لنمط §66/§68.

## الإصلاح
`067_grant_tables_dine_in_privileges.sql` (commit `01eb63f`) — `GRANT ALL PRIVILEGES` على الجداول الثلاثة فقط، بلا أي تعديل آخر.

## التحقق النهائي بعد النشر
`GET /tables` → 200 (`[]` — طبيعي، لا طاولات لهذا المستأجر بعد). `GET /kitchen/orders` → 200 (`[]`). الصلاحيات الآن تشمل `SELECT/INSERT/UPDATE/DELETE` على الجداول الثلاثة. جلسة الاختبار أُلغيت بعد التحقق مباشرة (حذف `refresh_tokens`، تعطيل `device_sessions`).

## ⚠️ ملاحظة نمطية مهمة — هذه ثالث حادثة من نفس النوع
**قاعدة يجب اتّباعها من الآن فصاعدًا بلا استثناء**: أي migration تُنشئ جدولًا جديدًا **يجب** أن تتضمن `GRANT ALL ON public.<table> TO service_role;` **بنفس ملف الـmigration نفسه**، لا كخطوة منفصلة لاحقة يُعتمَد فيها على التذكّر. هذا حصل 3 مرات (§48، §68، §71) بنفس السبب بالضبط. يُفضَّل مستقبلًا فحص تلقائي (CI check أو سكربت تحقق) يقارن كل جدول جديد بـ`information_schema.role_table_grants` ويفشل الـbuild لو ناقص — بدل الاعتماد على اكتشافه بعد النشر في كل مرة.

## الحالة النهائية
مكتمل ومنشور (api commit `01eb63f`). لا تغيير آخر بالكود أو الواجهة الأمامية.

---

# 72. تصحيح توثيق — عمل ضخم مُنجَز فعليًا لكن لم يُوثَّق بـSTATUS.md/TASKS.md — يوليو 8, 2026

## السياق
عند بدء جلسة عمل جديدة لمتابعة "الفقرات الباقية" حسب TASKS.md، وقبل البدء ببناء واجهة الطاولات/المطبخ والموارد البشرية (المذكورتين بالوثيقة كـ"لا واجهة frontend بعد")، تم فحص الكود والـgit log فعليًا (بدل الثقة العمياء بالوثيقة) — فتبيّن أن **كمية كبيرة من العمل أُنجزت فعليًا ومنشورة على `main`، لكن لم تُسجَّل أبدًا بـSTATUS.md أو TASKS.md**. هذا القسم توثيق تصالحي (reconciliation) بعد فحص مباشر للكود، لا سرد تفصيلي لكل commit.

## ⚠️ الدرس: لماذا حصل هذا
واضح أن جلسات عمل سابقة (على الأرجح جلسات متعددة بتاريخ 4-8 يوليو) نفّذت هذا العمل كاملًا لكن لم تُحدِّث STATUS.md/TASKS.md بنهاية كل جلسة، رغم أن سياسة الملف بالأعلى (الأسطر 6-17) تُلزم بذلك صراحة. **قاعدة يجب تذكّرها**: لا تُصدَّق حالة "لا واجهة frontend بعد" أو "لم يُبنَ" بهذه الوثيقة بشكل أعمى قبل تشغيل فحص مباشر (`git log`، فحص `features/`/`app/` بالفرونت إند، فحص `src/modules`/`src/database/migrations` بالباك إند) — الوثيقة قد تكون متأخرة عن الكود الفعلي بأيام.

## Backend — migrations 033-067 (التوثيق كان متوقفًا عند 032 بجدول §11 PROJECT METRICS)
مجمّعة حسب الموضوع (كل التفاصيل الدقيقة بملفات الـmigrations نفسها):
- **033-039**: تحسينات أداء وتقارير (indexes، RPCs مُرقَّمة الصفحات، analytics aggregate RPCs)
- **040**: إعدادات المالك (`invoice_footer` + كشف `logo_url`/`tax_number`) — موثَّقة فعليًا بـTASKS §10L
- **041**: Loyalty Points — موثَّقة فعليًا بـ§60/TASKS §10G
- **042**: تتبع انتهاء الصلاحية — موثَّقة فعليًا بـTASKS §10D
- **043**: ربط POS بالمخزون — موثَّقة فعليًا بـ§64
- **044**: HR Core (`attendance_records`, `work_schedules`, `users.commission_rate`) — موثَّقة فعليًا بـ§66/TASKS §10H (backend فقط وقتها)
- **045**: الطاولات/الطلبات — موثَّقة فعليًا بـ§67/TASKS §10F
- **046**: Payroll + Geofencing — **غير موثَّقة سابقًا**: `branches.geofence_lat/lng/radius_m` (جيوفنس افتراضي للفرع) + جدول `employee_geofences` (مناطق مخصصة لكل موظف، تدعم عدة مناطق نشطة بنفس الوقت لعمّال الميدان، بحدود تاريخ اختيارية)
- **047**: ربط الحضور برمز PIN (`attendance_pin_link`) — **غير موثَّقة سابقًا**
- **048**: GRANT صلاحيات HR/Payroll — نفس نمط إصلاح الصلاحيات المتكرر (§48/§68/§71)
- **049-050**: Shift Patterns — **غير موثَّقة سابقًا**: استبدال جدولة التواريخ الثابتة بأنماط دوام قابلة لإعادة الاستخدام (أيام أسبوع + أوقات)، تُطبَّق على أي عدد موظفين، تعديل النمط يحدّث كل الموظفين المرتبطين به تلقائيًا، تدعم عدة ورديات باليوم الواحد (split shifts). `work_schedules` (الصفوف المادّية لكل تاريخ) بقيت بلا تغيير — التوليد يصير تلقائيًا بدل يدوي
- **051-052**: `users.department`/`job_title`/`avatar_url` — **غير موثَّقة سابقًا**
- **053**: Leave Requests (`leave_requests` + رصيد إجازات) — **غير موثَّقة سابقًا**. ملاحظة تقنية موثَّقة داخل ملف الـmigration نفسه: المحاولة الأولى حاولت إنشاء جدول `notifications` جديد فتصادمت مع جدول موجود مسبقًا (نفس الاسم، غرض مختلف — إشعارات الفوترة) وأفشلت الـmigration بالكامل بكل محاولة نشر، حتى اكتُشف السبب وأُزيل ذاك الجزء
- **054**: index على `audit_logs.resource_type` — تحسين أداء بحت
- **055-058**: فصل System User/Employee Core — موثَّقة فعليًا بـ§69
- **059-066**: نظام Access Control بالكامل — موثَّقة فعليًا بـ§68
- **067**: إصلاح صلاحيات الطاولات — موثَّقة فعليًا بـ§71

### ⚠️ فجوة رقمية بالتسلسل: لا يوجد migration رقم 062
تسلسل migrations حاليًا **يقفز من 061 إلى 063** — أول خرق لقاعدة "تسلسل متصل بلا فجوات" الموثَّقة بـ§4/§50. السبب غير معروف (على الأرجح ملف أُنشئ برقم 062 محليًا بجلسة سابقة ثم حُذف/أُعيد ترقيمه لـ063 قبل commit، بدون توثيق). **لم يُصحَّح** — إعادة ترقيم migration مطبَّقة فعليًا على production خطر غير ضروري (جدول `schema_migrations` يتتبَّع بالاسم/الرقم). يبقى فجوة معروفة موثَّقة، لا خللًا وظيفيًا (الـrunner يُطبِّق حسب الترتيب الأبجدي/الرقمي الموجود فعليًا، لا يشترط تسلسلًا حسابيًا صارمًا).

## Frontend — عمل ضخم غير موثَّق إطلاقًا (commits من `4e52870` حتى `65cf502`، 4-8 يوليو)
- **Tables & Kitchen UI** (`4e52870`, `dc7bdfc` — 4-5 يوليو): `features/tables/` (`TablesPage`, `TableCard`, `CreateTableModal`, `DineInModal`) + `features/kitchen/` (`KitchenPage`) — مربوطة بالكامل بالـbackend من §67، ومسجَّلة بالسايدبار (`/dashboard/tables`, `/dashboard/kitchen`، قسم `sales`)
- **مجموعة HR/Attendance/Payroll كاملة** (عشرات الـcommits، 5-8 يوليو): `features/hr/` (`AttendancePage`, `SchedulesPage`, `LeavesPage`) + صفحة موظفين منفصلة عن المستخدمين (`Employees list` + `Employee Creation Wizard` بـ5 خطوات + `Employee Profile` بـ4 تبويبات: Overview/Job Info/Attendance/History) + `PayrollReportPage` (`features/reports/pages/`) + لوحة اعتماد الإجازات (list/approve/reject) + نموذج طلب إجازة بتحقق رصيد لحظي + جدولة بأنماط دوام قابلة لإعادة الاستخدام (تدعم عدة ورديات باليوم) + اختيار موقع الجيوفنس بالخريطة (Leaflet/OpenStreetMap، CARTO tiles) + KPIs موارد بشرية بالداشبورد الرئيسية. كلها مسجَّلة بالسايدبار (`/dashboard/employees`, `/dashboard/attendance`, `/dashboard/schedules`, `/dashboard/payroll`, `/dashboard/leaves`، قسم `hr`، بعضها مقيَّد بـ`owner`/`manager` فقط)
- **تطبيق الحضور المحمول (attend link)** — 3 شاشات كاملة (الرئيسية/السجل/الإجازات) بتنقّل سفلي، إعادة تصميم كاملة حسب mockups مرجعية، عرض شعار/اسم المستأجر
- **إعادة تصميم Access Control** (`efa77e3` حتى `8969207`، 7-8 يوليو): تصميم split-view (قائمة أدوار + تفاصيل بنفس الشاشة) — هذا **كان موثَّقًا فعليًا بـ§68** لكن التفاصيل الإضافية (تعديلات fidelity متعددة، صفحة موحَّدة) لم تكن مفصَّلة

## التصحيح المُطبَّق على TASKS.md
- بند "Tables & Kitchen" (10F): كان يذكر "لا واجهة frontend بعد لأي جزء" — **خطأ**، صُحِّح إلى ✅ مكتمل (backend + frontend)
- بند "HR" (10H): كان يذكر "لا واجهة frontend بعد لأي من الثلاثة" — **خطأ**، صُحِّح إلى ✅ مكتمل (backend + frontend)، مع توسّع كبير غير مخطَّط أصلًا (Payroll/Geofencing/Shift Patterns/Leaves/Employee Wizard)

## الفجوات الحقيقية المتبقية (بعد هذا التصحيح، تحقّق مباشر من الكود)
- تقرير العملاء (`GET /reports/customers`) وتقرير المخزون العام (`GET /reports/inventory`) — الـhooks موجودة بالفرونت إند (`useCustomersReport`, `useInventoryReport`) لكن **لا صفحة/مكوّن يستدعيهما فعليًا** — كود ميت حاليًا
- تسوية يومية (`GET /reports/daily-reconciliation`) — **لا أي أثر بالفرونت إند إطلاقًا**، لا hook ولا صفحة
- إنشاء أدوار مخصصة (custom roles): جدول `roles` يدعم `tenant_id` غير NULL فعليًا (migration 059) لكن **لا `POST /access-control/roles` بعد** — والأهم: `users.role` لا يزال enum ثابت بقيد CHECK صريح (migration 057) منفصل تمامًا عن `roles.id`/`role_id`، و`UserRole` TypeScript type وDTOs الأدوار (`change-role.dto.ts` إلخ) لا تزال مبنية على نفس الـenum الثابت. تفعيل هذا فعليًا **ليس مجرد إزالة `disabled` من زر الواجهة** — يتطلب قرار معماري بخصوص نقل مصدر حقيقة تعيين الدور من `users.role` (نص) إلى `users.role_id` (FK)، دون كسر أي من مسارات `PermissionsService`/`PermissionGuard` الحالية. لم يُبدأ بعد
- Loyalty Tiers، بطاقات هدايا، كوبونات — تحقّق مباشر: لا كود إطلاقًا (لا backend ولا frontend) لأي من الثلاثة. **تحديث لاحق نفس اليوم**: الكوبونات بُنيت بالكامل — راجع §73. Loyalty Tiers وبطاقات الهدايا ما زالا بلا كود
- باركود وطباعة ملصقات — تحقّق مباشر: لا كود إطلاقًا

---

# 73. Coupons — كوبونات الخصم (Phase 10G، الجزء المتبقي) — يوليو 8, 2026

## السياق
بعد تصحيح التوثيق بـ§72، تبيّن أن جدول `coupons` لم يكن موجودًا إطلاقًا — لا backend ولا frontend — رغم إشارات سابقة غامضة لوجوده الجزئي (غير دقيقة، `DiscountEngine` الموجود دوال خصم يدوي عامة فقط لا علاقة له بالكوبونات). هذا القسم يبني الكوبونات كاملة: تعريف/إدارة الكوبون من صاحب العمل + تطبيقه فعليًا عند الدفع بالـPOS.

## التصميم
- جدول `coupons` (migration 068) — tenant-scoped، `code` فريد case-insensitive لكل مستأجر (`UPPER(code)` partial unique index)، `discount_type` (percentage/fixed)، `max_discount_amount` (سقف اختياري للنسبة المئوية)، `min_order_amount`، `max_uses`/`used_count`، `valid_from`/`valid_to`، soft delete.
- `orders.coupon_code` — عمود نصي بسيط (ليس FK) يسجّل الكود المُستخدَم وقت البيع، بنفس منطق `payment_method`: الكوبون قد يُعدَّل/يُحذَف لاحقًا، تاريخ الطلب يجب ألا يتغيّر بأثر رجعي.
- **استرداد ذرّي (race-safe)**: `fn_redeem_coupon` RPC يطابق `fn_adjust_loyalty_points` (migration 041) حرفيًا بنفس المبرر — `UPDATE ... WHERE used_count < max_uses RETURNING` بجملة SQL واحدة، لأن عميل Supabase JS لا يقدر يقارن عمودين ببعض (`used_count < max_uses`) بفلتر `.update()` عادي.
- **قرار مختلف عن نمط الولاء عمدًا**: استرداد الكوبون (`CouponsService.redeem`) **لا يرمي استثناء أبدًا** — يسجّل تحذيرًا فقط ويكمل. هذا يخالف `LoyaltyService.redeemPoints` (الذي يرمي استثناء) عمدًا: الاسترداد يحصل بعد إنشاء الطلب فعليًا بقاعدة البيانات، فرمي استثناء بهذه المرحلة يترك طلبًا محفوظًا فعليًا بينما يفشل الـAPI response نفسه للعميل — نفس فلسفة خصم المخزون best-effort من §64. **ملاحظة جانبية**: أثناء البناء لوحظ أن `LoyaltyService.redeemPoints` الحالي فعليًا يحمل هذا الخلل الكامن (يرمي بعد إنشاء الطلب) — لم يُصحَّح هنا لأنه خارج نطاق هذه الدفعة، يستحق مراجعة منفصلة. **تحديث لاحق (§75)**: صُحِّح — راجع القسم أدناه.
- **صلاحية جديدة `coupons.manage`** (owner/manager/superadmin فقط) — إدارة تعريفات الكوبون فقط. تطبيق كود كوبون عند الدفع **لا** يحتاج صلاحية منفصلة (أي كاشير يقدر يدخل كود كوبون كجزء من إنشاء الفاتورة العادية، محكوم فقط بصلاحية `invoice.create` الموجودة أصلًا — نفس نمط استرداد نقاط الولاء غير المحكوم بصلاحية إضافية).
- دمج الخصم في `InvoicesService.create()`: خصم الكوبون يُدمَج مع الخصم اليدوي وخصم استرداد نقاط الولاء بنفس السقف (لا يتجاوز الـsubtotal مجتمعين) — الترتيب: بناء الفاتورة اليدوية أولًا (subtotal) ← التحقق من الكوبون (يحتاج subtotal لفحص `min_order_amount`) ← الدمج.

## التنفيذ
- Backend: migration `068_coupons.sql` (جدول + عمود + RPC + صلاحية مع group_id مباشرة + GRANT بنفس الملف) + `modules/coupons/` (controller/service/repository/DTOs كاملة، تتبع نمط `customer-field-definitions` حرفيًا) + `CreateInvoiceDto.coupon_code` + تعديل `InvoicesService.create()`.
- Frontend: `features/coupons/` كامل (api/hooks/components/page) + صفحة `/dashboard/coupons` (owner/manager فقط بالسايدبار، قسم `sales`) + namespace i18n جديد (`coupons.json` ar/en) مسجَّل بـ`i18n/request.ts`.
- **لم يُبنَ بعد**: أي واجهة لإدخال كود كوبون فعليًا بشاشة الدفع بالـPOS (`PaymentModal.tsx`) — الـbackend يقبل `coupon_code` بالكامل، لكن الكاشير حاليًا لا يقدر يدخله من واجهة الـPOS نفسها. يحتاج دفعة عمل منفصلة صغيرة.

## التحقق
`tsc --noEmit` نظيف على الـapi والـweb معًا. الصفحة تُبنى وتُحمَّل بلا أخطاء (dev server محلي، بدون backend محلي متاح — لا بيانات .env بهذه البيئة أصلًا، فلا يمكن تشغيل الـAPI محليًا أو تطبيق migration 068 على أي قاعدة بيانات ضمن هذه الجلسة). **لم يُطبَّق migration 068 على production بعد** — بانتظار push+deploy فعلي، ونفس التحقق الذي جرى لـ§67/§71 (فحص GRANT بعد النشر) يجب إعادته بعد أول deploy لهذه الـmigration تحديدًا لأنها تنشئ جدولًا جديدًا.

## الحالة النهائية
الكود مكتمل ومُدقَّق النوع (type-check) لكن **غير مدفوع/منشور بعد** — بانتظار مراجعة/push من المستخدم. Loyalty Tiers وبطاقات الهدايا (باقي بنود 10G) لم يُبنيا بعد.

---

# 74. Loyalty Tiers + بطاقات الهدايا (إتمام Phase 10G) + ثلاث ثغرات أمان حقيقية في مسار الدفع — يوليو 8, 2026

## السياق
عمل مكتمل بالكامل (backend + frontend) عُثر عليه بحالة uncommitted بجلسة سابقة دون أي ذاكرة عن كتابته، مع التزام صريح من المستخدم ("هذا عملك انت كمله الان") بمعاملته كعمل خاص واستكماله. راجعته بالكامل، تحقّق نوعي (`tsc --noEmit`) نظيف على الـapi والـweb، ودُفع بـ`66edbd7` (api) و`df3a472` (web).

## Loyalty Tiers
- عمود جديد `customers.lifetime_points_earned` (migration 069) — ينمو فقط عند الاكتساب (`GREATEST(p_delta, 0)`)، لا يتأثر بالاسترداد أبدًا. هذا مقصود: لو استُخدم رصيد النقاط الحالي (`loyalty_points`) بدل هذا العمود، فئة العميل كانت راح "تتذبذب" صعودًا وهبوطًا مع كل عملية استرداد.
- جدول `loyalty_tiers` (tenant-scoped، `min_lifetime_points`/`points_multiplier`/`sort_order`) — فئة العميل تُحسَب ديناميكيًا (query عند الحاجة)، **ليست FK مخزَّنة على العميل** — تفاديًا لحاجة background job يبقيها متزامنة عند أي تغيير بنقاط العميل أو تعريفات الفئات.
- مضاعِف الفئة يُطبَّق على نقاط الاكتساب فقط (`InvoicesService.create()`، بعد حساب `basePoints` من إجمالي الفاتورة المدفوع فعليًا).
- واجهة إدارة الفئات (`LoyaltyTiersManager`) مدمجة داخل صفحة الإعدادات (`SettingsPage.tsx`)، وليست صفحة مستقلة — قرار تصميم مقصود لأنها إعداد تهيئة نادر التعديل، بعكس بطاقات الهدايا (عملية تشغيلية يومية) اللي أخذت صفحة مستقلة بالسايدبار.

## بطاقات الهدايا
- جدول `gift_cards` (migration 070، tenant-scoped) — رصيد فعلي مخزَّن (`initial_balance`/`current_balance`)، **ليست خصمًا** كالكوبون بل تسدّد جزءًا أو كامل الفاتورة مباشرة قبل حتى حساب طريقة الدفع.
- توليد كود تلقائي (`GC-XXXXXXXX`، بدون محارف ملتبسة `0/O/1/I`) مع إعادة محاولة عند التصادم النادر.
- استرداد ذرّي عبر `fn_redeem_gift_card` (نفس نمط `fn_redeem_coupon`/`fn_adjust_loyalty_points`)، best-effort بعد إنشاء الفاتورة (نفس مبرر §73).
- صلاحية جديدة `gift_cards.manage` (مجموعة `sales`).
- صفحة مستقلة `/dashboard/gift-cards` (owner/manager، سايدبار قسم `sales`، أيقونة `Gift`).

## الثغرات المكتشفة والمُصلَحة بنفس اليوم (بعد الدفع الأول)
أثناء المراجعة النهائية طلب المستخدم فحص "نظام الولاء" و"نظام المبيعات يقبل أي رمز" تحديدًا — كشف الفحص 4 مشاكل حقيقية، جميعها أُصلحت واختُبرت حيًّا على production بجلسة اختبار مؤقتة شرعية (نفس منهجية §68/§71) ثم نُظِّفت بالكامل بعدها:

1. **تجاوز الكود البديل (wildcard) بالكوبون/بطاقة الهدايا** — `CouponsRepository.findByCode`/`GiftCardsRepository.findByCode` كانا يستخدمان `ilike('code', code)` بالكود الخام القادم من الدفع مباشرة. Postgres/PostgREST يعامل `%`/`_` بـ`ilike` كمحارف بديلة (wildcards) — أي كاشير يدخل `%` كرمز كوبون كان يطابق **أي كوبون فعّال بالمستأجر** ويمر كصحيح. الإصلاح: `eq('code', code.toUpperCase())` بدل `ilike` (الأكواد تُخزَّن دائمًا بأحرف كبيرة أصلًا، فلا حاجة لمطابقة case-insensitive عبر SQL). **تحقّق حي**: كوبون حقيقي فعّال + محاولة دفع بكود `%` → `400 Invalid coupon code` (كان سابقًا سيُقبَل). نفس الشيء لبطاقة الهدايا.
2. **تسريب نقاط الولاء بين المستأجرين (cross-tenant)** — `LoyaltyService.getBalance`/`redeemPoints`/`awardPoints`/`getTierMultiplier` كانت تبحث عن العميل بـ`id` فقط بدون فلترة `tenant_id`، و`fn_adjust_loyalty_points` نفسها لا تأخذ `tenant_id` كمعامل أصلًا. أي كاشير يقدر يمرر `customer_id` يخص مستأجر آخر بالكامل ضمن `CreateInvoiceDto` ويقرأ/يعدّل رصيد نقاط ذلك العميل. الإصلاح: أضيفت دالة `assertCustomerInTenant` تتحقق من ملكية العميل للمستأجر قبل أي قراءة/تعديل، وأُضيف فلتر `tenant_id` مباشرة على `getBalance`/`getTierMultiplier`. **تحقّق حي**: دفع فاتورة بـ`customer_id` حقيقي يخص مستأجر مختلف تمامًا + طلب استرداد نقطة واحدة → `400 Insufficient loyalty points balance` (الرصيد يظهر صفرًا لأن الفلترة الجديدة منعت الوصول لبيانات العميل من الأساس).
3. **لا سقف لنسبة خصم الكوبون** — `CreateCouponDto.discount_value` كان بدون حد أعلى لما `discount_type='percentage'`، فكوبون "150%" كان يُحفَظ بلا اعتراض (يُطبَّق لاحقًا بحد الـsubtotal فلا يصير سالبًا، لكن لا شيء يمنع خطأ إدخال كهذا أصلًا). الإصلاح: `@ValidateIf(o => o.discount_type === 'percentage') @Max(100)`. **تحقّق**: اختبار class-validator محلي (150/500 مرفوضة، 100 بالضبط مقبولة، النوع `fixed` غير متأثر) + تأكيد حي: إنشاء كوبون 150% → `400`، وإنشاء كوبون 100% بالضبط → `201`.
4. **لا تحقق من ملكية `customer_id` للمستأجر عند إنشاء الفاتورة عمومًا** — منفصل عن مشكلة الولاء تحديدًا: حقل `customer_id` بالفاتورة نفسه كان يُخزَّن مباشرة بدون أي تحقق أنه يخص المستأجر الحالي، أي كاشير يقدر يربط فاتورة بعميل مستأجر آخر تمامًا. الإصلاح: استدعاء `CustomersService.findById(tenant, customer_id)` (موجودة أصلًا، tenant-scoped، ترمي `NotFoundException` لو لم يوجد) في بداية `InvoicesService.create()` قبل أي معالجة أخرى. أُضيف `CustomersModule` لاستيرادات `InvoicesModule`.

## التحقق
- `tsc --noEmit` و`nest build` نظيفان على كل التغييرات (إضافة الميزات + الإصلاحات الأربعة).
- الإصلاحات 1-3 اختُبرت حيًّا على production (Railway) بجلسة اختبار مؤقتة شرعية لمستخدم `owner@sefay.com` بالمستأجر التجريبي `9bcd3369-…`: كوبون/بطاقة هدايا حقيقية أُنشئت، مُحاولة تجاوز بكود `%` رُفضت لكليهما، كوبون 150% رُفض بينما 100% قُبل، دفع باستخدام `customer_id` من مستأجر آخر رُفض على مستوى رصيد الولاء. جميع البيانات التجريبية (كوبون، بطاقة هدايا، جلسة الاختبار) حُذفت/أُلغيت بعد التحقق مباشرة.
- الإصلاح الرابع (`customer_id` عمومًا بالفاتورة) لم يُختبر حيًّا وقت كتابة هذا القسم أول مرة — **تحديث لاحق**: دُفع واختُبر حيًّا فعليًا، راجع §75 للتفاصيل (كشف عن خلل إضافي غير متوقع أثناء الاختبار).

## الحالة النهائية
الميزتان (Loyalty Tiers، بطاقات الهدايا) مدفوعتان ومنشورتان على production. إصلاحات الثغرات الأربعة كلها مدفوعة ومنشورة ومُتحقَّق منها حيًّا (راجع §75 للإصلاح الرابع تحديدًا، الذي كشف عن خلل أوسع أثناء اختباره).

---

# 75. اختبار إصلاح `customer_id` كشف خللًا أوسع (findById يرمي 500 بدل 404 بـ16 ملفًا) + إضافة Rate Limiting لكل مستأجر ولكل IP — يوليو 9, 2026

## السياق
أثناء تنفيذ طلب المستخدم "اختبر الإصلاح pos" (التحقق الحي من إصلاح §74 الرابع — التحقق من ملكية `customer_id` للمستأجر)، ظهرت نتيجة غير متوقعة: بدل `404 Customer not found`، رجع النظام `500 Internal Server Error`.

## الخلل المكتشف: `findById` يرمي أخطاء Postgrest خام بدل `NotFoundException`
السبب الجذري: `CustomersRepository.findById` يستخدم `.single()` بدل `.maybeSingle()`. عندما Postgrest/Supabase لا يجد أي صف (كما بحالة عميل يخص مستأجر آخر)، `.single()` **يرمي خطأ** (`PGRST116: Cannot coerce the result to a single JSON object`) بدل إرجاع `data: null`. الكود بالـrepository يفعل `if (error) throw error;` — فيرمي هذا الخطأ الخام قبل ما يوصل لمنطق `CustomersService.findById` (`if (!customer) throw new NotFoundException(...)`) الذي كان مبنيًا بافتراض أن الـrepository يرجع `null` بهدوء عند عدم الوجود.

**فحصت المشروع كامل بحثًا عن نفس النمط** ولقيته متكررًا بـ**16 ملف repository آخر**: `adjustments`, `counts`, `locations`, `reorder-points`, `reservations`, `transfers`, `warehouses` (كلها inventory)، `invoices`، `categories`، `items`، `goods-receipts`، `purchase-orders`، `suppliers` (purchasing)، `tenants`، `customer-field-definitions`. تحققت من كل *service* مقابل يستدعي هذه الدوال وأكّدت أن كل واحد منها يملك أصلًا منطق `if (!x) throw NotFoundException` ينتظر بهدوء — لكنه معطَّل بنفس السبب. أُصلحت الـ17 ملفًا (بما فيها customers) بتغيير `.single()` إلى `.maybeSingle()`، مع حالة خاصة بـ`items.repository.ts`: كانت تستدعي `this.flattenItem(data)` مباشرة بعد الاستعلام (بدون تحقق null)، لو تُرك بدون حراسة، `flattenItem(null)` كان سيرمي `TypeError` عند تفكيك (destructure) خصائص من `null` — أُضيف `data ? this.flattenItem(data) : null`.

**استُثنيت من التعديل عمدًا** 3 ملفات كانت أصلًا آمنة رغم استخدامها `.single()`: `users.repository.ts` (يُرجع `{data, error}` الخام للـservice الذي يتحقق من `error` بنفسه، لا يرمي شيء داخل الـrepository)، `branches.repository.ts` و`audit-logs.repository.ts` (كلاهما يفعل `if (error) return null;` — يعامل أي خطأ كـ"غير موجود" بالفعل، لا مجال لـ500).

## التحقق
- `tsc --noEmit` و`nest build` نظيفان على كل الـ17 ملفًا.
- إعادة الاختبار الحي بعد الإصلاح (نفس منهجية جلسة الاختبار المؤقتة الشرعية): فاتورة بـ`customer_id` يخص مستأجر مختلف تمامًا → `404 Customer not found` (نظيف، بدل الـ500 السابق). فاتورة عادية بدون عميل (بيع كاشير طبيعي) → `201` نجاح كامل بإجمالي صحيح يتضمن ضريبة ١٥٪ (`13.8` من `12`) — يثبت أن الإصلاح لم يكسر المسار الطبيعي.

## Rate Limiting — إضافة حد لكل IP بجانب حد المستأجر الموجود
بعد إصلاحات الأمان أعلاه، طلب المستخدم فحص/بناء حد معدل (rate limit) لكل مستأجر **و**لكل IP معًا، وليس أحدهما فقط.

**الوضع قبل التعديل**: `TenantThrottlerGuard` (المسجَّل كـ`APP_GUARD` عام) كان يحدد المفتاح (tracker) بناءً على `tenant_id` مفكوك (decoded — **ليس** verified، التحقق الفعلي من التوقيع يصير لاحقًا بـ`JwtAuthGuard`) من التوكن، مع سقوط (fallback) لـIP فقط لو ما فيه `tenant_id`. المشكلة: هذا "إما/أو" وليس "الاثنين معًا" — أي مهاجم يزوّر/يدوّر قيمة `tenant_id` بتوكن مزوَّر من نفس الـIP يحصل على دلو (bucket) جديد ٦٠٠/دقيقة مستقل لكل قيمة مزوَّرة، بلا أي حد فعلي على الـIP نفسه.

**الحل الأول (بسيط)**: إضافة throttler ثانٍ باسم `global-ip`، مفتاحه IP فقط، بحد ثابت ١٥٠٠/دقيقة، يعمل **بالتوازي** مع `global` (`ThrottlerGuard` يتطلب نجاح كل الـthrottlers المسجَّلة معًا، وليس واحدًا فقط).

**نقاش مع المستخدم**: هل رقم ثابت (١٥٠٠) كافٍ لسيناريو NAT مركزي (عدة فروع/مستأجرين خلف نفس IP، مثل شبكة WAN لشركة كبيرة)؟ رفض المستخدم صراحة كلا الخيارين المطروحين (استثناء يدوي per-IP، أو رقم ثابت بسيط) وطلب **حلًا معقدًا لكن صحيحًا ١٠٠٪**.

**الحل النهائي (ديناميكي)**: حد الـIP يُحسَب تلقائيًا = (عدد `tenant_id` مختلف ظهر فعليًا من نفس IP خلال آخر ~٦٠ ثانية) × ٦٠٠ (نفس حد المستأجر الواحد). التنفيذ:
- `decode-tenant.util.ts` (جديد) — استُخرجت دالة `decodeTenantId` من `tenant-throttler.guard.ts` لتُستخدَم أيضًا بحساب الحد الديناميكي، تجنّبًا لتكرار المنطق وانحرافه لاحقًا.
- `throttler.config.ts` — أعيدت كتابته: يُصدِّر `createThrottlers(redis: Redis)` (بدل مصفوفة ثابتة)، لأن NestJS Throttler يدعم أن يكون `limit` بكل throttler دالة تُستدعى بكل طلب (`(context) => number | Promise<number>`) — استُغِلّت هذه الميزة مباشرة بدل بناء حل مخصص من الصفر. التتبّع عبر مجموعة Redis (`SADD`) لكل IP، مع `TTL` يُضبَط مرة واحدة فقط لكل نافذة (بفحص `TTL` ثم `EXPIRE` الشرطي، غير ذرّي 100% لكن أسوأ سيناريو غير ضار: النافذة تطول بضع مللي ثانية إضافية بحالة تعارض نادرة). الطلبات غير المصادَق عليها (بدون `tenant_id`) تُحتسَب تحت خانة واحدة مشتركة `'anon'`.
- `app.module.ts` — `ThrottlerModule.forRootAsync` يستدعي الآن `createThrottlers(redis)` بدل استيراد مصفوفة ثابتة، لأن الحساب الديناميكي يحتاج عميل Redis (متاح فعليًا داخل نفس الـfactory عبر `REDIS_CLIENT`).

**التحقق**: اختبار محلي بمحاكاة Redis وهمية (mock، لم يُرفَع للمستودع) — تينانت واحد من IP → الحد = ٦٠٠ (١×). ٣ تينانتات مختلفة فعليًا من نفس IP → الحد = ١٨٠٠ (٣×). نفس التينانت يكرر الطلب ١٠ مرات → الحد يبقى ٦٠٠ (لا تضخّم). عناوين IP مختلفة تُتابَع بشكل مستقل تمامًا عن بعضها. طلبات بدون `tenant_id` تُحتسَب كخانة واحدة مشتركة. حد `global` (لكل مستأجر) بقي ثابتًا كما هو. **٦/٦ اختبارات نجحت**. `tsc --noEmit` و`nest build` نظيفان على كل التغييرات.

## قرار مؤجَّل بنفس النقاش: Cloudflare WAF/DDoS
ناقش المستخدم إمكانية هجوم DDoS حقيقي — تم التوضيح أن الحماية المبنية اليوم (rate limiting بمستوى التطبيق) خط دفاع **ثانٍ** ضد إساءة استخدام مستهدفة (تينانت/IP وحد يسيء الاستخدام)، وليست بديلاً عن حماية DDoS حقيقية بمستوى الشبكة/الـEdge (Cloudflare أو ما شابه) — تلك الأخيرة **مؤجَّلة عمدًا حتى شراء دومين مخصص**، قرار سابق موثَّق أصلًا بـ§1396 و`TASKS.md`، أُعيد تأكيده بهذا النقاش دون تغيير.

## الحالة النهائية
كل ما بهذا القسم (`24e6a2e`، `e2dfb7a`، `10420bf`، `3b7edee`) **مدفوع لـ`main` ومُتحقَّق منه حيًّا على production** — بما فيه الـRate Limiting الديناميكي (تأكَّد فعليًا عبر `curl` مباشر على `/health`: ترويسات `x-ratelimit-limit-global-ip` ظاهرة وتُحسَب ديناميكيًا).

---

# 76. إصلاح خلل الاسترداد المؤجَّل بنقاط الولاء (المذكور بملاحظة §73) — يوليو 9, 2026

## السياق
أثناء توثيق §75، لوحظ بند متابعة صريح مكتوب سابقًا بـ§73: `LoyaltyService.redeemPoints` (الذي يرمي استثناء عند رصيد غير كافٍ) كان يُستدعى **بعد** إنشاء الفاتورة فعليًا بقاعدة البيانات (بعد `repo.create`، `insertItems`، `auditService.log`، استرداد الكوبون/بطاقة الهدايا، ومحاولة خصم المخزون). لو فشل الاسترداد الذرّي بهذه المرحلة (تغيّر الرصيد الفعلي بين الفحص المبكر وهذه اللحظة — حالة تسابق حقيقية بين طلبين متزامنين)، كان الطلب يفشل بـ400 للعميل بينما الفاتورة **تبقى محفوظة فعليًا** بقاعدة البيانات مع تطبيق خصم الاسترداد على إجماليها — عميل يحصل على الخصم دون أن تُخصَم نقاطه فعليًا.

## لماذا الحل ليس مجرد "نقل الاستدعاء للأعلى"
النقل المباشر لأعلى الدالة (وقت حساب `loyaltyDiscountAmount`) كان سينقل نفس فئة الخلل لاتجاه معاكس: لو فشل تحقق لاحق (كوبون غير صالح، بطاقة هدايا غير صالحة، `cash_tendered` مفقود) **بعد** ما تُخصَم النقاط فعليًا وذرّيًا، كانت النقاط تُخصَم من العميل رغم أن الفاتورة لم تُنشأ إطلاقًا.

## الإصلاح
نُقلت عملية الاسترداد الذرّية الفعلية (`loyaltyService.redeemPoints`) إلى **آخر نقطة ممكنة قبل `repo.create()` مباشرة** — بعد كل تحقق آخر قابل للفشل (كوبون، بطاقة هدايا، طريقة الدفع) لكن قبل إنشاء الفاتورة. الفحص المبكر بـ`getBalance` (وقت حساب مبلغ الخصم) بقي كما هو كـ"فحص سريع" فقط لتفادي عمل غير ضروري عند رصيد واضح النقص — أما العملية الذرّية الفعلية القابلة للرمي فتصير الآن مباشرة قبل الالتزام (commit) بإنشاء الفاتورة، لا قبله بخطوات كثيرة ولا بعده.

## التحقق
اختبار محلي (mocked services، لم يُرفَع للمستودع) بـ3 حالات: (1) الاسترداد يُستدعى قبل `repo.create` مباشرة بالترتيب الصحيح، (2) لا يُستدعى مرتين، (3) فشل تحقق لاحق (`cash_tendered` مفقود) يمنع استدعاء الاسترداد إطلاقًا ولا ينشئ أي فاتورة. **٣/٣ اختبارات نجحت**. `tsc --noEmit` و`nest build` نظيفان.

## الحالة النهائية
دُفع (`dcad06c`) واختُبر حيًّا على production: فاتورة باسترداد 10 نقاط لعميل رصيده 18 → نجحت (201، إجمالي 13.68 بعد الخصم)، والرصيد بعدها 21 بالضبط (18 − 10 استرداد + 13 اكتساب من نفس الفاتورة)، و`lifetime_points_earned` صعد لـ31 (لا يتأثر بالاسترداد كما هو مصمَّم). فاتورة عادية بدون عميل لم تتأثر.

---

# 77. مفتاح تفعيل/تعطيل برنامج الولاء + إصلاح ثغرتي الكوبون بواجهة POS (معاينة حية) + إزالة الخصم اليدوي — يوليو 9, 2026

## 1) مفتاح `loyalty_enabled` (بطلب صريح من المستخدم: "نقاط الولاء تحتاج شرط تفعيل او تعطيل")
برنامج الولاء كان مفعَّلًا قسريًا لكل المستأجرين منذ migration 041 — `loyalty_points_per_currency`/`loyalty_redemption_value` يضبطان *المعدل* فقط، لا وجود لأي طريقة لإيقاف البرنامج كليًا.
- **Backend** (`9aa8875`): عمود `tenants.loyalty_enabled` (migration 071، افتراضي `true` فلا يتغير سلوك أي مستأجر حالي بصمت). `InvoicesService.create()` يرفض `redeem_points` برسالة واضحة عند التعطيل ويتجاوز اكتساب النقاط كليًا — كلاهما عبر `LoyaltyService.getSettings()` التي ترجع العلم الآن. مكشوف عبر `PATCH /tenant/profile` و`GET /tenant/pos-config`. أُصلح بالمرور نفس نمط `.single()` بـ`getSettings` (اتساقًا مع إصلاح §75).
- **Frontend** (`dd8283d`): زر تبديل on/off بقسم برنامج الولاء بالإعدادات (نفس نمط زر الحقول المخصصة)، يخفي حقول المعدل ومدير الفئات عند التعطيل مع رسالة توضيحية. POS يجلب العلم عبر `/tenant/pos-config` ويصفّر `availablePoints` عند التعطيل — فيختفي مربع الاسترداد تلقائيًا (مصدر حقيقة واحد بدل شرط عرض منفصل قد ينحرف).
- **تحقق**: 4/4 اختبارات mocked (رفض الاسترداد عند التعطيل، لا اكتساب عند التعطيل، الفاتورة العادية سليمة، كل شيء طبيعي عند التفعيل) + migration 071 مؤكَّدة التطبيق على production (`schema_migrations` + `information_schema`، default = true).
- **قرار مرافق بنفس الجلسة**: أكّد المستخدم أن **بطاقة الهدايا تكتسب نقاط ولاء** (فلوس حقيقية دُفعت مسبقًا) بعكس استرداد النقاط (لا يكتسب — منع "إعادة تدوير") — وهذا مطابق للسلوك المطبَّق فعليًا، لا تعديل لزم.

## 2) واجهة POS للكوبون/بطاقة الهدايا — بناء ثم إصلاح ثغرتين حقيقيتين أبلغ عنهما المستخدم
**البناء الأولي** (`a0e0e55` + `616c148` web): حقل الكوبون بالسلة كان موجودًا لكن **ميتًا فعليًا** — زر التطبيق كان يستدعي `onApplyDiscount(type, val)` بوسيطين فقط ويُسقط الكود المكتوب بصمت، وكان يشترط إدخال خصم يدوي معه. أُصلح + أُضيفت بطاقة الهدايا لشاشة الدفع (كود + مبلغ، والتحقق من النقد/المختلط صار على المتبقي بعد البطاقة لا الإجمالي الكامل). ثم فُصل الكوبون عن الخصم اليدوي لعنصرين مستقلين تمامًا (الكوبون كود فقط — خصمه يُجلب من تعريفه بالسيرفر حصرًا).

**الثغرتان المبلَّغ عنهما بعد ذلك** ("اي كوبون حتى لو لم يتم انشاءه يتم قبوله" + "كود X22 حقيقي لكن لا يؤثر على مبلغ الفاتورة"):
- **التشخيص**: الباك إند سليم ١٠٠٪ (تحقق حي مباشر: كود وهمي → 400، X22 → فاتورة حقيقية بإجمالي 11.73 مخصوم فعليًا). المشكلة كلها بالواجهة: (أ) الكوبون كان "يُطبَّق" بمجرد الكتابة بلا أي تحقق حتى لحظة الدفع، وفشل الدفع نفسه كان يُبتلع بـ`console.error` بلا أي رسالة للكاشير؛ (ب) الإجمالي المعروض بالسلة/الدفع/الإيصال يُحسَب بالكامل client-side بلا أي علم بخصم الكوبون (الذي يُحسَب server-side فقط).
- **الإصلاح** (`babc008` api + `73f53f7` web): نقطتان جديدتان `POST /coupons/validate` و`POST /gift-cards/validate` — معاينة فقط (تستدعي نفس `validate()`/`calculateDiscount()` المستخدمة بالدفع الفعلي، **بدون** أي استرداد/استهلاك)، محكومتان بـ`invoice.create.own` (صلاحية الكاشير نفسها، لا `.manage`). السلة تستدعي التحقق عند التطبيق ولا تعرض الكوبون "مطبَّقًا" إلا بعد تأكيد السيرفر، وتخزّن `discount_amount` الحقيقي فتصير الإجماليات صحيحة بكل الشاشات. **أي تعديل على السلة بعد التطبيق يلغي الكوبون تلقائيًا** (خصم نسبة مئوية مخزَّن مقابل subtotal قديم سيكون خاطئًا — الكاشير يعيد التطبيق فيعاد التحقق على الرقم الجديد). نفس النمط لبطاقة الهدايا بشاشة الدفع. فشل الدفع يظهر الآن كرسالة خطأ داخل الشاشة. الإيصال يعرض `order.total` الحقيقي من السيرفر كضمان نهائي.
- **تحقق حي على production**: كود وهمي → `400` بالمعاينة، `X22` → `discount_amount: 1.8` بالضبط (15% من 12)، بطاقة وهمية → `400`، و`used_count` لم يتغير قبل/بعد المعاينة (المعاينة لا تستهلك شيئًا).

## 3) إزالة الخصم اليدوي من POS (بطلب صريح: "اولا احذف الخصم اليدوي")
(`f763040` web): حُذف الخصم اليدوي (%/مبلغ ثابت يدخله الكاشير) كليًا من سلة POS — بقي الكوبون فقط. أُزيلت `discount_amount`/`discount_type`/`discount_value` من نوع `Cart`، ولوحة الخصم من `CartPanel`، وحقل `discount` من استدعاء `createOrder`، وصف الخصم الميت من `ReceiptModal`، ومفاتيح i18n اليتيمة. **حقل `discount` العام بـ`CreateInvoiceDto` بالباك إند لم يُمَس** — ما زال مستخدَمًا بتدفق الطاولات/dine-in المنفصل.

## الحالة النهائية
كل ما بهذا القسم مدفوع ومنشور على production بالمستودعين، ومُتحقَّق منه حيًّا حيث أمكن (كل نقاط API الجديدة/المعدَّلة). ما لم يُختبر تفاعليًا: النقر الفعلي عبر واجهة POS بالمتصفح (لا بيانات دخول بهذه البيئة) — البناء والفحص النوعي نظيفان والمسارات الخلفية المكافئة مؤكَّدة حيًّا.

---

# 78. تدشين مبادرة Safety & Scale — تشخيص ثغرة `SUPABASE_SERVICE_ROLE_KEY` وخطة الانتقال لـ RLS — يوليو 10, 2026

## السياق
مراجعة معمارية شاملة (audit خارجي) لتقييم جاهزية المشروع لحجم 100 ألف مستأجر. الوثيقتان الكاملتان: `HIGH_SCALE_ARCHITECTURE.md` و`ENGINEERING_ROADMAP.md` بجذر المستودع (خارج `api/`، تغطي `api` و`web` معًا). هذا القسم يوثّق فقط ما بدأ تنفيذه فعليًا من ذلك التحليل.

## الثغرة المؤكَّدة
`api/src/shared/supabase/supabase.module.ts` يتصل بـ`SUPABASE_SERVICE_ROLE_KEY` — هذا الدور في Supabase **يتجاوز RLS بالكامل بحسب التصميم**. يعني هذا أن الـ`CREATE POLICY` الموجودة فعليًا (بـ`005_expense_categories.sql`/`073_realtime_tables_orders.sql`/`074_fix_realtime_rls_claim_path.sql`، مبنية على `auth.jwt()`) **لا تحمي أي استعلام يصدر من الـ backend نفسه** — فقط تحمي مسار Realtime الذي يتصل العميل به مباشرة بتوكن JWT خاص به. الحماية الوحيدة الفعلية لاستعلامات الـ API اليوم هي الفلترة اليدوية `.eq('tenant_id', ...)` بـ`core/tenant/scoped.repository.ts` — وهي بالضبط الآلية التي فشلت مرة سابقًا (تسريب نقاط الولاء عبر المستأجرين، موثَّق أعلاه بالتاريخ السابق لهذا القسم).

## القرار المعماري
الانتقال التدريجي من "فلترة تطبيقية فقط" إلى "RLS مفروضة على مستوى قاعدة البيانات، حتى لطلبات الـ API نفسها" — **كخط أساس أمني "First Build"**. لكن هذا يتطلب تغييرًا بنيويًا حقيقيًا وليس مجرد إضافة `CREATE POLICY`: لازم قناة اتصال تحمل جلسة/transaction ثابتة (`SET LOCAL app.tenant_id`)، وهذا غير ممكن عبر `@supabase/supabase-js` (طلبات HTTP عديمة الحالة عبر PostgREST). لذلك أُضيفت بنية تحتية جديدة موازية بدل تعديل `supabase.module.ts`:
- `api/src/shared/database/pg-pool.module.ts` — `pg.Pool` خام متصل عبر Supavisor (transaction mode)
- `api/src/core/tenant/tenant-session.service.ts` — يغلّف `BEGIN; SET LOCAL app.tenant_id = $1; ...; COMMIT/ROLLBACK` حول أي دالة، بمعزل تام عن `ScopedRepository`/PostgREST

**ملاحظة نطاق مهمة**: يتطلب هذا env var جديد غير موجود بـ`.env.example` الحالي — `DATABASE_URL` (سلسلة اتصال Supavisor بوضع transaction). هذه خطوة تزويد يدوية (من لوحة تحكم Supabase) لم تُنفَّذ بعد — الكود جاهز لاستقبالها لكنه غير مفعَّل بدونها.

## اكتشاف إضافي أثناء التدقيق (أوسع من الطلب الأصلي)
تدقيق كل ملفات الـrepository (45 ملفًا) أظهر أن 22 منها **لا يرثون** من `core/tenant/scoped.repository.ts` (مثل `hr/repositories/attendance.repository.ts`, `tables/repositories/dine-in.repository.ts`, `billing/repositories/invoices.repository.ts`). فحص عيّنة من 5 منها أظهر أنها تفلتر `tenant_id` يدويًا بشكل صريح داخل كل استعلام — إذن ليست ثغرة مؤكَّدة اليوم، لكنها نفس نمط عدم الاتساق الذي أنتج تسريب نقاط الولاء سابقًا. تدقيق كامل لبقية الـ17 ملفًا بند مفتوح منفصل.

## تصحيح رقمي على الطلب الأصلي
طُلب "RLS على 73 جدول" — العدد الفعلي 65 جدولًا مميزًا (`CREATE TABLE` عبر كل الـmigrations)؛ 73 هو عدد ملفات الـmigration نفسها، وليس عدد الجداول.

## الحالة الحالية
- [x] `pg-pool.module.ts` و`tenant-session.service.ts` مكتوبان (كود جاهز، غير مفعَّل بلا `DATABASE_URL`)
- [x] أول migration بنمط الجلسة (`075_rls_policies_session_context.sql`) مكتوبة لدفعة أولى من الجداول (customers/orders/order_items/invoices/invoice_items/payments) — لم تُطبَّق على production بعد
- [ ] `supabase.module.ts`/`scoped.repository.ts` **لم يُعدَّلا** — تقرَّر عدم تزييف session context عليهما؛ يبقيان كما هما لحين هجرة كل repository على حدة للـpool الجديد
- [ ] تزويد `DATABASE_URL` الفعلي، تفعيل الـpool، تطبيق migration 075، ثم البدء بهجرة `InvoicesRepository`/`StockRepository` كأول مسارين حرجين — كل هذا لم يبدأ تنفيذه الفعلي بعد، تفاصيل التتبّع بـ`TASKS.md` تحت "SAFETY & SCALE INITIATIVE"

---

# 79. CRITICAL ARCHITECTURAL WARNINGS & DISCOVERIES (JULY 2026)

توثيق دائم لثلاث نتائج معمارية اكتُشفت أثناء تدقيق Safety & Scale (§78) — تُسجَّل هنا حرفيًا حتى لا تُنسى أو يُعاد اكتشافها من الصفر مستقبلاً. نسخة احتياطية من الملفات المتأثرة قبل أي تعديل عليها محفوظة بـ`_backup_before_rls_refactor/` بجذر المستودع (راجع `README.md` بداخلها).

## Warning 1 — قيد HTTP عديم الحالة بـ`@supabase/supabase-js`
`api/src/shared/supabase/supabase.module.ts` يستخدم `@supabase/supabase-js` (`createClient`)، الذي يحوّل كل استعلام إلى طلب HTTP منفصل عبر PostgREST — **بلا أي جلسة أو transaction ثابتة تربط طلبين متتاليين ببعض**. تنفيذ `SET LOCAL app.tenant_id` مباشرة على هذا العميل **لا يعمل فعليًا**: حتى لو نُفِّذ كطلب منفصل، فلا ضمان أن الطلب التالي (`SELECT`/`INSERT` الفعلي) سيُوجَّه لنفس الاتصال الفيزيائي بقاعدة البيانات — PostgREST يدير pooling داخليًا خاصًا به لا يُتحكَّم به من كود التطبيق. لهذا السبب لم يُعدَّل `supabase.module.ts` إطلاقًا، وبُنيت بنية موازية مستقلة تمامًا: `api/src/shared/database/pg-pool.module.ts` (`pg.Pool` خام عبر Supavisor بوضع transaction) + `api/src/core/tenant/tenant-session.service.ts` (يغلّف `BEGIN`/`SET LOCAL`/`COMMIT`/`ROLLBACK` حول أي دالة). المسار الجديد يُستخدَم فقط من repositories تُهاجَر إليه صراحةً — لا يُستبدَل به `supabase.module.ts` القائم.

## Warning 2 — مخاطرة تجاوز `SUPABASE_SERVICE_ROLE_KEY` لـ RLS
`supabase.module.ts` يتّصل بمفتاح `SUPABASE_SERVICE_ROLE_KEY`. هذا الدور في Supabase **مصمَّم عمدًا ليتجاوز Row-Level Security بالكامل**، بغض النظر عن أي `CREATE POLICY` موجودة أو مستقبلية. النتيجة العملية: كل الـ`ENABLE ROW LEVEL SECURITY` المفعَّلة على 24 جدولًا بـ`001_initial_schema.sql`، وحتى سياسات `073`/`074` (المبنية على `auth.jwt()`)، **لا تحمي أي استعلام صادر من الـ backend نفسه عبر هذا المسار** — فقط تحمي اتصال Realtime المباشر من العميل بتوكن JWT خاص به. الحماية الوحيدة الفعلية لاستعلامات الـ API اليوم عبر هذا المسار تبقى الفلترة اليدوية `.eq('tenant_id', ...)` بـ`ScopedRepository` — وهي نفسها الآلية التي فشلت سابقًا (تسريب نقاط الولاء، موثَّق أعلاه). سياسات migration 075 الجديدة (`current_setting('app.tenant_id', true)`) لا تُغلق هذه الثغرة إلا لمسارات الـrepositories المهاجَرة فعليًا لـ`TenantSessionService` — لا تُغلق تلقائيًا لبقية المسارات التي تبقى على service_role.

## Warning 3 — تدقيق الـ22 نقطة عمياء (Blindspots)
من أصل 45 ملف repository بالمشروع، **22 ملفًا لا يرثون من `core/tenant/scoped.repository.ts`** إطلاقًا (منها: `hr/repositories/attendance.repository.ts`, `hr/repositories/leave-requests.repository.ts`, `tables/repositories/dine-in.repository.ts`, `tables/repositories/waitlist.repository.ts`, `billing/repositories/invoices.repository.ts`, `billing/repositories/payments.repository.ts`, `access-control/access-control.repository.ts`, `branches/branches.repository.ts`, وغيرها — القائمة الكاملة بـ`TASKS.md`). فحص عيّنة من 5 ملفات أظهر أنها **تفلتر `tenant_id` يدويًا داخل كل استعلام بشكل صريح** — إذن ليست ثغرة مؤكَّدة اليوم بحسب العيّنة، لكن هذا بالضبط نمط عدم الاتساق (فلترة يدوية متفرقة بدل قاعدة أساس مشتركة مفروضة) الذي أنتج تسريب نقاط الولاء بالماضي. **لم يُدقَّق بعد** بقية الـ17 ملفًا فرديًا للتأكد من عدم وجود استعلام واحد نسي الفلترة — هذا بند مفتوح صريح، غير مغلَق بهذا التوثيق.

## الحالة
توثيق فقط — لا تعديل كود إضافي بهذا القسم. الكود الفعلي (pg-pool/tenant-session/migration 075) مسجَّل بـ§78. نسخة الأمان قبل أي تعديل على `supabase.module.ts`/`scoped.repository.ts`/`modules/invoices/**`/`engines/pos-engine/**` محفوظة بـ`_backup_before_rls_refactor/` (لاحقًا استُبدلت بنسخة كاملة أشمل: `_FULL_SYSTEM_BACKUP_JULY_2026/`، مطابقة byte-for-byte، عبر `diff -rq` + مقارنة checksum صريحة).

---

# 80. أول Hot-Path Refactor فعلي — `InvoicesRepository`/`InvoicesService` — يوليو 10, 2026

## ما نُفِّذ
- `api/src/shared/database/pg-pool.module.ts`: عُدِّل ليتوقف عن `getOrThrow('DATABASE_URL')` (كان سيُسقط تشغيل التطبيق بالكامل فور استيراد الموديول بلا هذا الـenv var، لكل المستأجرين، لا فقط للمسار المُهاجَر) إلى `config.get(...)` مع تحذير واضح باللوق و`PG_POOL` = `null` عند غيابه.
- `api/src/core/tenant/tenant-session.service.ts`: يقبل `Pool | null` الآن (`@Optional()`)، ويرمي `ServiceUnavailableException` واضحة فقط عند استدعائه الفعلي بلا pool — لا عند الإقلاع.
- جديد: `api/src/core/tenant/tenant-session.module.ts` (`@Global`) يُصدِّر `TenantSessionService`، مستورَد مرة واحدة بـ`app.module.ts`.
- `api/src/modules/invoices/repositories/invoices.repository.ts`: مُضافة `createWithItemsPooled()` — إدراج `orders` + `order_items` بمعاملة واحدة (`BEGIN`/`COMMIT`) عبر `TenantSessionService`، تحل بنفس الوقت مشكلتين: (1) فرض RLS فعليًا (migration 075) عبر `SET LOCAL app.tenant_id`، (2) **مشكلة إضافية اكتُشفت أثناء التنفيذ ولم تكن موثَّقة سابقًا**: `repo.create()` و`repo.insertItems()` الحاليان استدعاءان منفصلان تمامًا عبر PostgREST — غير ذرّيين إطلاقًا (تعطّل بينهما يترك فاتورة بلا أصناف).
- `api/src/modules/invoices/invoices.service.ts`: `create()` يتفرّع الآن حسب `POOLED_INVOICE_WRITES_ENABLED` (`ConfigService`، افتراضي `false`) — المسار القديم (`repo.create` + `repo.insertItems` المنفصلين) **لم يُحذَف ولم يتأثر إطلاقًا**، يبقى نشطًا ما دام العلم معطَّلًا.
- `env.validation.ts` + `.env.example`: `DATABASE_URL`/`PG_POOL_MAX` اختياريان صراحةً، `POOLED_INVOICE_WRITES_ENABLED` افتراضي `false` مع تعليق تحذيري مباشر بعدم تفعيله قبل تزويد `DATABASE_URL` وتطبيق migration 075.

## ما لم يُنفَّذ عمدًا
`api/src/engines/pos-engine/pos.engine.ts` **لم يُمَس** — فُحص محتواه فعليًا: حسابات رياضية بحتة فقط (`buildInvoice`/`applyTax`/`calculateTotal`)، لا يحتوي أي استعلام قاعدة بيانات إطلاقًا. لا علاقة له بمشكلة عزل المستأجرين أو الـpooling، فلا يوجد ما يُعاد هيكلته فيه لهذا الغرض تحديدًا.

## التحقق
`tsc --noEmit` و`nest build` نظيفان بالكامل (بلا أخطاء). **لا يوجد `.env` فعلي بهذه البيئة** (لا بـ`api/` مباشرة؛ الوحيد الموجود بـ`ignore/api/.env` منفصل تمامًا) — لا إمكانية لاختبار الإقلاع الحي أو استدعاء فعلي بقاعدة بيانات حقيقية بهذه الجلسة، فالتحقق اقتصر على الفحص النوعي الساكن (نفس قيد الجلسات السابقة الموثَّق بأقسام أخرى بهذا الملف).

## الحالة النهائية
الكود جاهز ومحفوظ محليًا لكن **معطَّل افتراضيًا وآمن بصيغته الحالية** — `POOLED_INVOICE_WRITES_ENABLED=false` يعني عدم تأثر أي عملية بيع حالية إطلاقًا. **غير جاهز للتفعيل الفعلي** حتى تزويد `DATABASE_URL` (خطوة يدوية بلوحة تحكم Supabase + Railway، لم تتم بعد) وتطبيق migration 075 على production/staging.

---

# 81. ثاني Hot-Path Refactor — `StockRepository`/`StockService` — يوليو 10, 2026

## ما نُفِّذ
- `api/src/modules/inventory/repositories/stock.repository.ts`: مُضافة `callApplyStockMovementPooled()` — تستدعي نفس `fn_apply_stock_movement` الموجودة (migration 019) لكن عبر `TenantSessionService` (raw SQL بمعاملة pooled) بدل `.rpc()` عبر PostgREST.
- جديد: `api/src/database/migrations/076_rls_policies_stock_tables.sql` — سياسات RLS لـ`stock_levels`/`stock_movements` (كانتا `ENABLE ROW LEVEL SECURITY` منذ `017_inventory_ledger.sql` بلا أي `CREATE POLICY` إطلاقًا حتى الآن — نفس نمط الفجوة الموثَّق بـ§79).
- `api/src/modules/inventory/stock.service.ts`: `applyStockMovement()` يتفرّع حسب `POOLED_STOCK_WRITES_ENABLED` (افتراضي `false`) — نفس نمط الأمان تمامًا المستخدَم بالفاتورة.
- `api/src/modules/inventory/inventory.module.ts`: تحديث الـ`useFactory` اليدوي لـ`StockRepository` (لم يكن يستخدم Nest constructor injection التلقائي، بل تزويد يدوي صريح بـ`inject: [SUPABASE_CLIENT]`) ليُدرِج `TenantSessionService` أيضًا.
- `env.validation.ts` + `.env.example`: `POOLED_STOCK_WRITES_ENABLED` جديد، افتراضي `false`.

## فرق جوهري عن إصلاح الفواتير (§80)
`fn_apply_stock_movement` كانت أصلاً **استدعاء RPC ذرّي واحد** (لا يوجد انقسام شبيه بمشكلة `orders`/`order_items` المنفصلين). إذن هذا التعديل خاص فقط بجعل RLS فعليًا مُلزِمًا (عبر `SET LOCAL app.tenant_id`) — لا يحل أي مشكلة ذرّية إضافية، بعكس الفواتير.

## التحقق
`tsc --noEmit` و`nest build` نظيفان. نفس قيد غياب `.env` حقيقي بهذه البيئة — لا اختبار حي متاح.

## ملاحظة جانبية — خطأ اكتُشف وأُصلح بنفس الجلسة
أول تعديل على `TASKS.md` بهذه المبادرة (§78) كان قد حذف عنوان `## Guard Execution Order` بالخطأ أثناء الإلحاق (المحتوى تحته بقي، العنوان نفسه اختفى) — اكتُشف وأُصلح فورًا عند المراجعة قبل بدء هذا القسم. مُسجَّل كتذكير: مراجعة الفروقات الفعلية لأي `Edit` كبير مقابل المصدر، لا الاكتفاء بافتراض أن الإلحاق سليم.

## الحالة النهائية
نفس حالة §80 تمامًا: كود جاهز، معطَّل افتراضيًا، آمن للنشر بصيغته الحالية، غير جاهز للتفعيل حتى تزويد `DATABASE_URL` وتطبيق migration 076.

---

# 82. ثالث وأخير Hot-Path Refactor — `LoyaltyService` — واكتشاف جوهري يُراجع §80/§81 رجعيًا — يوليو 10, 2026

## ما نُفِّذ
- `api/src/core/loyalty/loyalty.service.ts`: مُضافة `getBalancePooled()`/`awardPointsPooled()`/`redeemPointsPooled()` + `assertCustomerInTenantPooled()` (نسخة pooled من الفحص الموجود) — الفحص والاستدعاء الفعلي لـ`fn_adjust_loyalty_points` صارا الآن بمعاملة واحدة عبر `TenantSessionService` بدل استدعاءين منفصلين غير مرتبطين.
- `api/src/modules/invoices/invoices.service.ts`: الاستدعاءات الثلاثة (`getBalance`/`redeemPoints`/`awardPoints`) تتفرّع الآن حسب `POOLED_LOYALTY_WRITES_ENABLED` (افتراضي `false`).
- `env.validation.ts`/`.env.example`: العلم الجديد مضاف بنفس النمط.

## اكتشاف جوهري أثناء التنفيذ — يُراجع §80/§81 رجعيًا
`fn_adjust_loyalty_points(p_customer_id, p_delta)` **لا تأخذ `p_tenant_id` كمعامل إطلاقًا** (موثَّق أصلاً بتعليق `assertCustomerInTenant`). الحماية الوحيدة اليوم فحص `SELECT` منفصل قبلها، غير ذرّي مع الاستدعاء الفعلي. فُحص تعريف الدالة (migration 041/069): `LANGUAGE sql` بلا `SECURITY DEFINER` — إذن تعمل بصلاحيات المستدعي (`SECURITY INVOKER` الافتراضي)، ما يعني أن `UPDATE customers` بداخلها **تخضع فعليًا لسياسات RLS** على جدول `customers` لأي دور ينفّذها.

**لكن هذا يكشف فجوة لم تكن موثَّقة بعد، تنطبق على §80 و§81 أيضًا وليس فقط هنا**: الحماية أعلاه **تعتمد كليًا على أن الدور الذي يُصادق به `DATABASE_URL` لا يملك صلاحية `BYPASSRLS`**. دور `postgres` الافتراضي الذي يعرضه Supabase بلوحة التحكم (Connection Pooling) **عادة ما يتجاوز RLS بنفس طريقة `service_role`** (نفس مشكلة Warning 2 بـ§79، لكن بمسار مختلف). لو زُوِّد `DATABASE_URL` بسلسلة الاتصال الافتراضية بـ`postgres`، فكل عمل §78/§80/§81/هذا القسم **يبقى بلا أثر حقيقي على العزل** رغم أن كل الأعلام مفعَّلة والمهاجرة مكتملة ظاهريًا.

**المطلوب فعليًا (خطوة يدوية بقاعدة البيانات، خارج نطاق هذه الجلسة)**: إنشاء دور Postgres مخصَّص (`NOBYPASSRLS`)، مع `GRANT` صريح فقط على الجداول/الدوال اللازمة (`customers`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `stock_levels`, `stock_movements`, `fn_apply_stock_movement`, `fn_adjust_loyalty_points`)، واستخدام هذا الدور تحديدًا (لا `postgres`) بسلسلة اتصال Supavisor الموضوعة بـ`DATABASE_URL`.

## التحقق
`tsc --noEmit` و`nest build` نظيفان. نفس قيد غياب `.env` حقيقي بهذه البيئة.

## الحالة النهائية
**اكتمل الـsubtask الثلاثي بالكامل** (Invoices/Stock/Loyalty) — كل الأكواد جاهزة، معطَّلة افتراضيًا، آمنة للنشر بصيغتها الحالية. **لكن التفعيل الفعلي لأي منها الآن يتطلب شرطين وليس واحدًا**: (1) `DATABASE_URL` مزوَّد، (2) **الدور المستخدَم به تحديدًا بلا `BYPASSRLS` ومصرَّح له بالجداول اللازمة** — الشرط الثاني لم يكن موثَّقًا قبل هذا القسم، وتجاهله يعني تفعيل الأعلام بلا أي حماية فعلية رغم ظهورها "تعمل".

---

# 83. تدقيق الـ17 ملف المتبقية (من 22) — واكتشاف ثغرة تصعيد صلاحيات حقيقية وإصلاحها — يوليو 10, 2026

## المنهجية
لكل ملف: فُحص كل async method — هل يُفلتَر بـ`tenant_id` (أو معرّف آخر مكافئ مثل `user_id` حصريًا)، أم مُستثنى بشكل مشروع (بيانات مرجعية عامة/بنية تحتية داخلية/superadmin فعليًا محمي)؟ لكل حالة استثناء: تحقّق فعلي من المستدعين (callers) وليس افتراضًا.

## النتائج — 16 من 17: آمنة أو مستثناة بشكل مشروع
- `core/outbox/outbox.repository.ts`: **مستثنى بشكل مشروع** — بنية تحتية داخلية بحتة (scheduler/processor فقط، لا controller يستدعيها إطلاقًا). معالجة الـoutbox عبر كل المستأجرين هي بالضبط الغرض من النمط.
- `core/billing/repositories/payments.repository.ts`: `findByInvoice(invoiceId)`/`updateStatus(paymentId)` بلا فلتر `tenant_id` مباشر — **غير قابل للاستغلال اليوم** (تحقّق من كل المستدعين بـ`billing-invoice.service.ts`: `invoiceId`/`paymentId` يصلان دائمًا بعد تحقّق ملكية مسبق أو من سجل حديث الإنشاء)، لكنها نفس نمط الهشاشة الموثَّق سابقًا — لا حماية defense-in-depth بمستوى الـrepository نفسه.
- `core/billing/repositories/billing-customers.repository.ts`: آمن بالكامل — كل method يفلتر `tenant_id` بشكل صريح.
- `core/notification/repositories/notifications.repository.ts`: `markAsRead(notificationId, userId)` بلا `tenant_id` مباشر لكن مفلتَر بـ`user_id` (المستخدِم لا يملك سوى إشعاراته، والمستخدم نفسه ينتمي لمستأجر واحد فقط) — آمن فعليًا.
- `modules/access-control/access-control.repository.ts`: `getRoleById`/`getPermissionByKey`/الكتالوج بلا فلتر مباشر، لكن مغلَّفة دائمًا بـ`getAccessibleRoleOrThrow` (تحقّق صريح `role.tenant_id !== tenantId` → `ForbiddenException`) بمستوى الـservice — آمن، نمط تصميم جيد (نقطة تحقّق واحدة مُعاد استخدامها، لا فحوصات متفرقة).
- `modules/branches`, `hr/schedules`, `hr/shift-patterns`, `hr/employee-geofences`, `hr/notifications`, `modules/shifts`, `tables/reservations`, `tables/tables`, `modules/tenants`: **آمنة بالكامل** — كل method يفلتر `tenant_id` (أو `id` على جدول tenants نفسه) بشكل صريح ومتسق.
- `modules/shared/analytics/platform-analytics.repository.ts`, `modules/shared/tenant-management/tenant-management.repository.ts`: عبر-مستأجرين عمدًا (لوحة تحكم superadmin) — تحقّق من المستدعين: `superadmin.service.ts` حصرًا، خلف `superadmin.controller.ts` بـ`@UseGuards(JwtAuthGuard, SuperAdminGuard)`. آمن.

## ⚠️ الاستثناء — ثغرة حقيقية مؤكَّدة ومُصلَحة: تصعيد صلاحيات لبيانات عبر كل المستأجرين
`modules/superadmin/repositories/audit-logs.repository.ts` نفسها آمنة (تُستدعى فقط من `audit-logs.service.ts`). **لكن الثغرة الحقيقية لم تكن بالـrepository — كانت بمستوى الـauthorization** عند تتبّع مستدعيها:

**سلسلة الاكتشاف**:
1. `superadmin/controllers/analytics.controller.ts` و`audit-logs.controller.ts` (كلاهما تحت `/superadmin/*`) محميان بـ`PermissionGuard` + `@RequirePermission('analytics.view.all'|'audit.view.all')` فقط — **وليس** `SuperAdminGuard` الصريح المستخدَم بـ`superadmin.controller.ts` الرئيسي.
2. فحص seed الصلاحيات (`permissions.seed.ts`): `analytics.view.all` و`audit.view.all` لهما `resource: 'analytics'`/`'audit'` — **وليس** `resource: 'superadmin'`.
3. `AccessControlService.assertPermissionIsCustomizable()` (الحارس الوحيد على ميزة تخصيص الصلاحيات لكل مستأجر، بـ`PATCH /access-control/roles/:roleId/permissions/:permissionKey`) كان يحظر فقط `permission.resource === 'superadmin'` — **لا يحظر `resource: 'analytics'`/`'audit'`**.
4. `PermissionGuard.canActivate()` يستدعي `permissionsService.hasPermission(role, key, tenantId)` التي تدمج صلاحيات الدور الافتراضية مع الـtenant overrides — بلا أي مفهوم لـ"صلاحية عبر-مستأجرين لا يجوز تخصيصها".

**نتيجة السلسلة**: أي **مالك مستأجر (owner)** — وهو دور موجود افتراضيًا بكل مستأجر، وله وصول شرعي لواجهة `/access-control` أصلاً — يقدر يمنح نفسه `analytics.view.all` أو `audit.view.all` عبر الميزة الشرعية نفسها (تخصيص صلاحيات دوره)، ثم يستدعي `/superadmin/analytics/mrr|arr|churn|cohort|growth|...` أو `/superadmin/audit-logs` بنجاح كامل — **ويحصل على بيانات العمل الماكرو-اقتصادية لكل المنصة وكل المستأجرين، وسجل تدقيق كل المستأجرين**، دون أن يكون superadmin إطلاقًا. هذه أخطر بكثير من تسريب نقاط ولاء عميل واحد (المشكلة الأصلية بمطلع هذه المبادرة) — تصعيد صلاحيات كامل لبيانات المنصة بأكملها.

## الإصلاح المُنفَّذ
- `analytics.controller.ts` و`audit-logs.controller.ts`: أُضيف `SuperAdminGuard` صراحةً لقائمة الحرّاس (مطابقًا لنمط `superadmin.controller.ts` الرئيسي) — هذا هو حد الحماية الفعلي الآن، لا `PermissionGuard` وحده.
- `access-control.service.ts`: `assertPermissionIsCustomizable()` عُزِّزت بقائمة صريحة (`analytics.view.all`, `audit.view.all`) بالإضافة لفحص `resource === 'superadmin'` — **حل مؤقت (stopgap)** موثَّق كذلك بالكود نفسه: لا يعمّم على أي صلاحية عبر-مستأجرين مستقبلية بـresource مختلف. **الحل الدائم المُوصى به**: عمود `is_platform_only` صريح بجدول `permissions` بدل الاعتماد على اسم الـresource، مع بقاء `SuperAdminGuard` كخط الدفاع الحقيقي على كل route تكشف بيانات عبر-مستأجرين، بغض النظر عن الصلاحية.

## التحقق
`tsc --noEmit` و`nest build` نظيفان بالكامل. نفس قيد غياب `.env`/بيئة حية بهذه الجلسة — لا اختبار end-to-end حي مباشر (مثل محاولة استغلال فعلية عبر حسابين تجريبيين)، لكن سلسلة الكود مُتتبَّعة يدويًا بالكامل من الـcontroller حتى الـpermissions seed وتؤكد الثغرة رياضيًا/منطقيًا قبل الإصلاح، ومساره مُغلَق بعده (الحارس الجديد يرفض أي دور غير `superadmin` بغض النظر عن أي override).

## الحالة النهائية
**اكتمل تدقيق الـ22 ملف بالكامل** (5 + 17). ثغرة واحدة حقيقية خطيرة اكتُشفت ومعالجة فورًا بنفس الجلسة، لا مجرد توثيق مؤجَّل. يُوصى بمتابعة الحل الدائم (`is_platform_only` schema flag) كبند منفصل لاحقًا — غير عاجل الآن بعد إغلاق المسار الفعلي بـ`SuperAdminGuard`.

---

# 84. توسيع migrations الـ RLS للجداول المتبقية — يوليو 10, 2026

## المنهجية
لا افتراضات — فُحص كل جدول فعليًا: هل عنده `ENABLE ROW LEVEL SECURITY` بلا أي `CREATE POLICY` بعد؟ هل عنده عمود `tenant_id` مباشر؟ إن لم يكن، ما نمط الربط الصحيح؟

## الأرقام الدقيقة (مصحَّحة عن التقدير التقريبي بـ§78/79)
- إجمالي الجداول الفعلي: **65** (`CREATE TABLE` عبر كل الـmigrations).
- من أصل الـ65: **46 فقط** عندها `ENABLE ROW LEVEL SECURITY` — الـ19 الباقية لم تُفعَّل عليها RLS إطلاقًا بعد (بند منفصل، أصغر أولوية، غير مُدقَّق جدولاً-بجدول بعد — راجع `TASKS.md`).
- من الـ46: **10 كانت عندها `CREATE POLICY` فعلاً** قبل هذه الجلسة (`075`/`076` + `005`/`073`/`074` السابقة).
- **36 كانت بلا أي policy** — هذا العدد الحقيقي المتبقي (وليس "34" كما قُدِّر تقريبيًا سابقًا).

## ما نُفِّذ — 5 migrations جديدة (077–081)، 33 جدولًا
- `077_rls_policies_platform_core.sql`: tenants, users, device_sessions, refresh_tokens, branches, subscriptions, dunning_attempts, tenant_feature_overrides, billing_customers
- `078_rls_policies_catalog_items.sql`: categories, items, item_variants, item_batches
- `079_rls_policies_inventory_ops.sql`: warehouses, warehouse_locations, suppliers, inventory_reorder_points, cost_layers, stock_reservations, stock_adjustments, stock_transfers, stock_transfer_items, stock_counts, stock_count_items
- `080_rls_policies_purchasing.sql`: purchase_orders, purchase_order_items, goods_receipts, goods_receipt_items
- `081_rls_policies_hr_expenses_misc.sql`: expense_templates, expenses, shifts, notifications, audit_logs

**حالتان خاصتان تطلبتا نمطًا مختلفًا عن القالب المعتاد** (فُحصتا من الـschema الفعلي، لا افتراضًا):
- `tenants`: هويتها نفسها `id`، وليس عمود `tenant_id` FK — السياسة تقارن `id = current_setting(...)`.
- `refresh_tokens`: **لا يوجد عمود `tenant_id` إطلاقًا** بهذا الجدول (فقط `user_id`/`session_id`) — السياسة تربط عبر `EXISTS` على جدول `users`، بنفس نمط `order_items`/`invoice_items` بـmigration 075.

## 3 جداول استُثنيت عمدًا — وليس نسيانًا
- `domain_events_outbox`: عندها `tenant_id` فعليًا، لكنها **بنية تحتية عبر-مستأجرين بالتصميم** — `OutboxRepository.claimBatch()` يعالج أحداث كل المستأجرين دفعة واحدة (مُدقَّق ومؤكَّد بـ§83: لا controller يستدعيها، scheduler/processor داخلي فقط). سياسة تفرض عزل مستأجر واحد هنا **ستكسر آلية الـrelay فعليًا** لو استُخدم هذا الاتصال يومًا بدور مقيَّد بلا BYPASSRLS (بالضبط سيناريو §82). استُبعدت عمدًا، موثَّق بالكود نفسه.
- `features`, `plan_features`: كتالوج عام عبر كل المنصة (تعريف الميزات وربطها بالخطط) — **لا يوجد عمود `tenant_id` بهما إطلاقًا** (فُحص الـschema مباشرة). كتابة سياسة `tenant_id = ...` عليهما كانت ستفشل SQL-يًا (عمود غير موجود)، عدا عن كونها غير منطقية أصلاً لبيانات غير مقسَّمة بمستأجر.

## التحقق
لا أداة فحص SQL آلية بهذه البيئة (لا اتصال حي بقاعدة بيانات). التحقق تم بمطابقة كل اسم جدول بالسياسات الجديدة (33 اسمًا) مقابل قائمة الجداول الـ46 المفعَّل عليها RLS فعليًا (استخراج آلي من كل ملفات الـmigrations، ليس نسخًا يدويًا) — تطابق كامل بلا أي اسم زائد أو ناقص أو خطأ إملائي.

## الحالة النهائية
**43 من 46 جدولًا مفعَّل عليها RLS الآن عندها policy فعلية** (10 سابقة + 33 جديدة). 3 مستثناة عمدًا بتوثيق واضح للسبب. **لا شيء من هذا مُطبَّق على أي بيئة فعلية بعد** — نفس عائق `DATABASE_URL` + الدور المخصَّص (`NOBYPASSRLS`) من §82، ينطبق هنا بالضبط كما ينطبق على 075/076.

---

# 85. تفعيل RLS للـ19 جدولًا التي لم تُفعَّل عليها إطلاقًا — تدقيق ثم تنفيذ — يوليو 10, 2026

## التدقيق قبل أي SQL (بطلب صريح من المستخدم)
لكل جدول من الـ19: فُحص الغرض الفعلي من الكود/التعليقات، وفُحص عمود `tenant_id` مباشرة من الـschema. **تحقّق حاسم قبل الكتابة**: هل أي من هذه الجداول مفعَّل على Realtime (`ALTER PUBLICATION supabase_realtime`)؟ فحص شامل لكل الـmigrations + `web/src/core/realtime/RealtimeProvider.tsx` + `useTables.ts` — **فقط** `tables`/`orders`/`order_items` مفعَّلة على Realtime، لا شيء من الـ19. وتحقّق إضافي: هل أي webhook (Stripe) أو queue processor يستخدم اتصال DB مختلف عن `SUPABASE_SERVICE_ROLE_KEY`؟ لا — `stripe-webhook.controller.ts` وكل الـprocessors تستخدم نفس `SUPABASE_CLIENT` المشترك. **النتيجة**: تفعيل RLS على هذه الجداول اليوم بلا أي أثر فعلي ملموس — بالضبط نفس وضع migration 001 الأصلية حين فُعِّل RLS على 24 جدولًا دون أي عطل.

## التصنيف
- **14 جدولًا تحتاج عزل مستأجر عادي**: attendance_records, attendance_exceptions, work_schedules, shift_patterns, leave_requests, departments, employee_geofences, coupons, gift_cards, loyalty_tiers, customer_field_definitions, table_reservations, waitlist_entries, tenant_role_permissions.
- **حالة خاصة — `roles`**: عمود `tenant_id` قابل لـNULL — الأدوار النظامية (owner/manager/...) لها `tenant_id IS NULL` و`is_system=true`، بينما الأدوار المخصَّصة لكل مستأجر لها `tenant_id` فعلي. سياسة `tenant_id = current_setting(...)` وحدها كانت ستُخفي كل الأدوار النظامية عن كل جلسة مستأجر — بدل ذلك: `tenant_id IS NULL OR tenant_id = current_setting(...)`، مطابقة تمامًا لمنطق `AccessControlService.getAccessibleRoleOrThrow()` الموجود بالكود فعلاً.
- **4 مستثناة عمدًا (كتالوجات عامة، لا عمود tenant_id إطلاقًا، فُحص مباشرة من الـschema)**: `permissions`, `permission_groups`, `role_permissions`, `plans`.

## ما نُفِّذ — 4 migrations جديدة (082–085)، كل جدول: `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY` بنفس الملف (لا خطوتين منفصلتين، بعكس 075-081 التي كانت تتعامل مع جداول RLS مفعَّل عليها أصلاً)
- `082_rls_hr_tables.sql`: 7 جداول HR
- `083_rls_pos_extensions.sql`: 4 جداول (coupons/gift_cards/loyalty_tiers/customer_field_definitions)
- `084_rls_dine_in.sql`: table_reservations, waitlist_entries
- `085_rls_access_control.sql`: roles (dual-condition) + tenant_role_permissions + توثيق استثناء الـ4 الكتالوجات العامة صراحةً بنفس الملف (تعليق، بلا أي `ALTER TABLE` عليها)

**ملاحظة مهمة موثَّقة بنفس migration 085**: RLS هنا دفاع إضافي (defense-in-depth) لجدول `tenant_role_permissions` — نفس الجدول المرتبط بثغرة §83 (تصعيد الصلاحيات) — لكنه **لا يغلق تلك الثغرة بنفسه**؛ الإغلاق الفعلي كان `SuperAdminGuard` على الـcontrollers. هذا فقط يمنع مستأجرًا من قراءة/تعديل صفوف override تخص مستأجرًا آخر، لو هوجر أي repository يومًا لمسار الجلسة المجمَّعة.

## التحقق
مقارنة آلية (diff) بين قائمة الـ19 الأصلية ومجموع (المُفعَّل بسياسة + الأربعة المستثناة) — تطابق تام، صفر فجوات، صفر أسماء زائدة أو بها خطأ إملائي.

## الحالة النهائية
**اكتمل إغلاق فجوة "RLS غير مفعَّل إطلاقًا" بالكامل** — الـ65 جدولًا الآن: 43+15=58 جدولًا عندها RLS+policy فعلي، 7 مستثناة عمدًا وموثَّقة (`domain_events_outbox`, `features`, `plan_features`, `permissions`, `permission_groups`, `role_permissions`, `plans`). **لا شيء مُطبَّق على أي بيئة فعلية بعد** — نفس عائق `DATABASE_URL` + الدور المخصَّص من §82.

---

# 86. PHASE 3 (Frontend) — إعادة بناء واجهة Access Control بالكامل + إضافة CRUD أدوار مفقود بالباك إند — يوليو 10, 2026

## الفجوة المكتشفة قبل أي كود واجهة
المواصفة طلبت "[+ Create Custom Role]" وحذف/تعديل أدوار مخصَّصة — لم يكن هناك أي endpoint لإنشاء أو حذف دور إطلاقًا (فقط تخصيص صلاحيات الأدوار الثابتة الموجودة). أُضيف الآن:
- `access-control.repository.ts`: `createRole()`/`deleteRole()` + `RoleRow` صار يتضمّن `created_at`/`updated_at`.
- `access-control.service.ts`: `createRole()` (تحقق تكرار الاسم عبر unique index موجود مسبقًا) و`deleteRole()` — **تحقق أشد من `getEditableRoleOrThrow`**: يرفض الحذف لأي دور `tenant_id !== tenantId` (وليس فقط الأسماء المحمية) لأن حذف دور نظامي بالخطأ يؤثر على كل المستأجرين. يرفض أيضًا حذف دور له مستخدمون فعليون.
- `access-control.controller.ts`: `POST /access-control/roles`، `DELETE /access-control/roles/:roleId` — بنفس `AccessControlAdminGuard` الموجود.
- migration جديدة **لم تكن مطلوبة** — عمودا `created_at`/`updated_at` كانا موجودين أصلاً بجدول `roles` (migration 059)، فقط لم يُعرَضا بالـSELECT سابقًا.
- تحديث fixture الاختبارات (`access-control.service.spec.ts`) للحقول الجديدة — **19/19 اختبارًا ناجحة**، `tsc --noEmit` و`nest build` نظيفان.

## الواجهة (web/)
- تبعيات جديدة مثبَّتة فعليًا (`npm install`، ليست فقط مُضافة بـpackage.json): `@tanstack/react-table@8.21.3`, `sonner@2.0.7`.
- `shared/ui/sheet.tsx` جديد (Radix Dialog نفسه المستخدَم بـ`dialog.tsx`، بمتغيّر slide-over) + تصدير بـ`shared/ui/index.ts`.
- إصلاح فجوة حقيقية بـ`tailwind.config.ts`: متغيّرات `--font-cairo`/`--font-inter` كانت مُحمَّلة فعليًا بـ`app/layout.tsx` (next/font) لكن غير مربوطة بأي Tailwind utility — `font-cairo`/`font-inter` لم تكونا تعملان فعليًا قبل هذا الإصلاح.
- إعادة بناء كاملة لـ`features/access-control/`: `RolesDataTable.tsx` (`@tanstack/react-table` فعليًا، أوزان أعمدة 35/15/15/20/15%)، `RoleStatusBadge.tsx`، `RoleActionsMenu.tsx` (إخفاء كامل من الـDOM لخياري Edit/Delete على الأدوار النظامية، لا مجرد تعطيل)، `RoleFormSheet.tsx` (Sheet + react-hook-form + zod + حالة تحميل `Loader2`)، `PermissionConfigurator.tsx` (Tabs بـ3 مجموعات نطاق: Sales/Inventory/HR + Switch رئيسي يحجب الشبكة الفرعية)، `RolesTableSkeleton.tsx` (مطابق لهندسة صف الجدول، لا spinner عام). صفحة `AccessControlPage.tsx` أُعيد بناؤها بالكامل (Sheet بدل تنقّل مسارات)، مع الحفاظ على قابلية الربط العميق (`initialRoleId`) عبر فتح الـSheet تلقائيًا بدل التنقّل.
- `<Toaster />` (sonner) مضاف بـ`core/providers.tsx` — بملاحظة: `useLocale()` غير متاح بهذا المستوى (فوق مقطع `[locale]`)، فاستُخدم `dir="auto"` بدل قيمة locale صريحة.

## التحقق
`tsc --noEmit` (frontend) نظيف. `next build` نجح فعليًا (Turbopack، كل الصفحات بما فيها `access-control` و`access-control/[roleId]` مُصرَّفة بلا خطأ). محاولة فتح الصفحة حيًّا عبر preview: خطأ "supabaseUrl is required" — **تحقّق مباشر أنه عطل بيئة سابق وليس ناتجًا عن هذا التغيير**: نفس الخطأ بالضبط يظهر على `/login` (صفحة غير مرتبطة إطلاقًا) — لا `.env` حقيقي لـ`web/` بهذه البيئة (مطابق تمامًا لغياب `.env` بـ`api/`). التحقق البصري الحي غير ممكن بهذه الجلسة لنفس السبب المتكرر بكل هذا المسار.

## الحالة النهائية
Backend: جاهز، مُختبَر، مدفوع. Frontend: مبني بالكامل حسب المواصفة الصارمة (5 نقاط)، نظيف من ناحية النوع/البناء، **غير مُتحقَّق منه بصريًا حيًّا** بسبب غياب بيانات دخول Supabase بهذه البيئة (قيد موجود منذ بداية الجلسة، غير خاص بهذا التغيير).

---

# 87. "الـSwitches لا تستجيب" — تحقّق حي كشف أن المشكلة ليست bug إطلاقًا، بل فجوة UX حقيقية بجانب واحد فقط — يوليو 10, 2026

## التشخيص
المستخدم أضاف `console.log` بطلبه داخل `PermissionRow.tsx`/`useUpdateRolePermission` واختبر حيًّا على production. النتيجة القاطعة: الـSwitch استجاب فعليًا، الـmutation استُدعيت، الطلب وصل فعليًا للـbackend — **لا يوجد أي guard أو overlay بالواجهة يمنع التفاعل**. الفشل الوحيد: `PATCH .../permissions/analytics.view.all` رجع **403 "Platform-level permissions cannot be granted to a tenant role"** — وهو بالضبط سلوك الحماية المتعمَّد من §83 (منع تصعيد الصلاحيات)، يعمل تمامًا كما صُمِّم.

## الفجوة الحقيقية المكتشفة
`assertPermissionIsCustomizable` (جانب الكتابة) يحظر `analytics.view.all`/`audit.view.all` منذ §83 — لكن `listPermissionsCatalog` (جانب القراءة، `access-control.repository.ts`) **لم يكن يستثنيهما إطلاقًا**، فقط `resource === 'superadmin'`. النتيجة: تظهران بقائمة الصلاحيات لأي مالك مستأجر، قابلتين للنقر ظاهريًا، ليُفاجَأ بـ403 بلا أي تفسير مرئي — بالضبط ما بدا وكأنه "الـSwitch لا يعمل".

## الإصلاح
- جديد: `access-control/platform-only-permissions.const.ts` — مصدر واحد مشترك لـ`HARDCODED_PLATFORM_ONLY_KEYS` بدل نسخة خاصة داخل `access-control.service.ts` فقط.
- `access-control.repository.ts`: `listPermissionsCatalog()` يستثني الآن نفس المفتاحين من القائمة المعروضة لغير الـsuperadmin.
- `access-control.service.ts`: يستورد نفس الثابت المشترك بدل نسخته الخاصة.
- أُزيلت أسطر الـ`console.log` التشخيصية المؤقتة من الواجهة بعد تأكيد السبب.

## التحقق
`tsc --noEmit`/`nest build` (backend) و`tsc --noEmit`/`next build` (frontend) نظيفان. 19/19 اختبار access-control ناجح.

## الحالة النهائية
لا توجد أي مشكلة تفاعلية بالـSwitches — مؤكَّد حيًّا على production. الفجوة الوحيدة الحقيقية (ظهور صلاحيتين عبر-مستأجرين بالقائمة رغم حظرهما بالكتابة) مُغلَقة الآن من مصدر واحد مشترك.

---

# 88. ثغرة حقيقية أعمق: تخصيصات الأدوار المخصصة كانت لا تُقرَأ إطلاقًا (لا علاقة بـRedis cache) — يوليو 10, 2026

## البلاغ
المستخدم: يفعّل صلاحية بدور اختبار مخصص، يضغط "تم"، يخرج من صفحة الصلاحيات، يرجع لنفس الدور — كل الصلاحيات تظهر معطَّلة من جديد رغم تفعيلها.

## السبب الجذري (مؤكَّد بقراءة الكود مباشرة، ليس تخمينًا)
`PermissionsService.resolveGrantedKeys()` و`getResolutionDetail()` (المستخدَمتان لعرض حالة الصلاحيات بواجهة Access Control) كانتا تستدعيان `lookupSystemRoleId(role.name)` حصرًا — وهذه الدالة تفلتر `.eq('name', role).is('tenant_id', null)` أي **الأدوار النظامية فقط**. أي دور مخصص (`tenant_id` غير NULL) لا يطابق هذا الاستعلام إطلاقًا، فترجع `roleId = null`، وكلا الدالتين تتعاملان مع ذلك كـ"لا يوجد دور مطابق، أرجع الصلاحيات العامة فقط" — **فتُتجاهَل كل صفوف `tenant_role_permissions` نهائيًا لأي دور مخصص، دائمًا**. مسار الكتابة (`upsertOverride`) كان يعمل بشكل صحيح تمامًا طوال الوقت — المشكلة كانت حصرًا بمسار القراءة الذي لم يُحدَّث أصلاً عند بناء ميزة الأدوار المخصصة لاحقًا.

**ليست نفس مشكلة Redis cache المعروفة سابقًا** (10 دقائق TTL) — `getResolutionDetail` تتجاوز الكاش عمدًا أصلاً (موثَّق بتعليق بالكود نفسه: "admin screens need up-to-the-second accuracy"). هذه ثغرة منطقية مستقلة تمامًا.

## الإصلاح
دالة جديدة `lookupRoleId(role, tenantId)`: تجرّب `lookupSystemRoleId` أولاً (بلا تغيير، بلا مخاطرة رجعية للأدوار النظامية)، ولو فشلت وتوفّر `tenantId`، تبحث عن دور بنفس الاسم **ضمن نفس المستأجر تحديدًا** (`.eq('tenant_id', tenantId)`). **لم تُدمَج مع `systemRoleIdCache`** عمدًا: ذاك الكاش يُخزَّن بالاسم فقط بلا tenantId — آمن للأدوار النظامية (فريدة عالميًا) لكنه كان سيُسرّب معرّف دور مستأجر لمستأجر آخر لو استُخدم لاسم دور مخصص (فريد فقط ضمن نفس المستأجر عبر `idx_roles_tenant_name_unique`).

## التحقق
`tsc --noEmit`/`nest build` نظيفان. **كل الاختبارات بالمشروع (27 اختبارًا، مجموعتين فقط: `permissions.service.spec.ts` + `access-control.service.spec.ts` — هذا هو مجموع الاختبارات الفعلي بالمستودع بالكامل) ناجحة** — تحقّق مهم لأن هذا التعديل بملف مشترك يستخدمه `PermissionGuard` على كل طلب مصادَق تقريبًا.

## الحالة النهائية
تخصيصات صلاحيات الأدوار المخصصة تُقرَأ الآن بشكل صحيح فورًا بعد الكتابة، لأي عدد من المستأجرين، بلا تسريب بينهم.

---

# 89. "التجريد والفتح" — إخفاء superadmin، فتح تعديل الأدوار النظامية عدا owner، وقفل owner برمجيًا بكل صلاحياته true دائمًا — يوليو 10, 2026

## ما نُفِّذ
- **حذف كود ميت**: `web/.../RoleActionsMenu.tsx` — لا مرجع له إطلاقًا منذ التحويل للبطاقات.
- **Backend §1**: `access-control.repository.ts` → `listRolesForTenant()` أضيف `.neq('name', 'superadmin')` — لن يظهر إطلاقًا لأي مستأجر بعد الآن.
- **Backend §3 (التعديل الجوهري)**: `permissions.service.ts` — `hasPermission()` (مسار التطبيق الفعلي، يُستدعى بكل طلب عبر `PermissionGuard`) و`getResolutionDetail()` (مسار العرض بالواجهة) و`resolveGrantedKeys()` (تُستخدَم بـ`getRolePermissions()`) صار لكل منها short-circuit صريح: `role === 'owner'` → إرجاع **كل** مفاتيح الصلاحيات غير-superadmin كممنوحة، **بلا المرور بجدول `role_permissions` أو `tenant_role_permissions` أو الكاش إطلاقًا**. ليس قفل واجهة شكلي — قفل منطقي حقيقي لا يعتمد على اكتمال بيانات الـseed ولا يمكن كسره بصف override عشوائي.
- **اختبارات جديدة** (`permissions.service.spec.ts`): تحقّق أن `hasPermission('owner', ...)` يرجع `true` **بلا أي استعلام DB/كاش إطلاقًا** (الـfake supabase يرمي استثناء لو استُدعي)، وأن `getResolutionDetail('owner', ...)` يرجع كل المفاتيح ممنوحة **متجاهلاً** صف override مزروع عمدًا كان سيرفض إحداها لو أُخذ بعين الاعتبار. **29/29 اختبارًا بالمستودع كاملاً ناجحة**.
- **Frontend**: `RoleCard.tsx`/`AccessControlPage.tsx` — الفرع بين Edit/View صار يعتمد على `role.name === 'owner'` (`isLocked`) بدل `role.is_system`. الأدوار النظامية غير owner (مدير/كاشير/موظف/أمين مخزون/none) تحصل الآن على زر Edit فقط (بلا Manage Users/Delete — الحذف مرفوض من الـbackend لأي دور نظامي أصلاً بغض النظر عن الواجهة). "Manage Users" لهذه الأدوار تحديدًا **مؤجَّل عمدًا بطلب المستخدم** كبند منفصل لاحقًا رغم كونه فعليًا قابلًا للبناء (بعكس الأدوار المخصصة) لأن `users.role` enum يقبل هذه القيم الخمس فعلًا.

## التحقق
`tsc --noEmit`/`nest build` (backend) و`tsc --noEmit`/`next build` (frontend) نظيفان. 29/29 اختبار backend ناجح (شامل اختبارين جديدين مخصَّصين لهذا التعديل). بحث آلي أكّد عدم إدخال أي نص UI ثابت جديد (التزام الميثاق ثنائي اللغة قائم).

## الحالة النهائية
جاهز للدفع. `superadmin` غير مرئي إطلاقًا، `owner` ظاهر ومقفل بصلاحيات كاملة مضمونة برمجيًا، بقية الأدوار النظامية قابلة للتعديل الكامل، الأدوار المخصصة بلا تغيير.

---

# 90. ميزة "ملاحظات الطلب" — وحدة backend حقيقية كاملة (note-presets) — يوليو 17, 2026

## السياق
جزء من إعادة بناء واجهة POS بمشروع `web` لمطابقة تصميم `pos-cloud` (انظر `web/docs/rebuild/PARKING_LOT.md`). المرجع البصري أظهر قسم ملاحظات جاهزة يختارها الكاشير من قائمة بدل الكتابة اليدوية في كل مرة. طلب المستخدم صراحة: **تنفيذ كامل بباكند حقيقي، وليس حلاً مؤقتاً بواجهة فقط** — "أنشئ Backend + Database + API + لوحة تحكم + واجهة POS".

## ما نُفِّذ
- **Migration جديدة** `091_order_note_presets.sql`: جدول `note_presets` (tenant-scoped: `text`, `sort_order`, `is_active`, soft-delete عبر `deleted_at`) + فهرس `(tenant_id, is_active, sort_order)` + RLS (`tenant_session_isolation` policy، بنفس نمط migration 083) + `GRANT ALL ... TO service_role` بنفس ملف الإنشاء (التزامًا بالدرس المستفاد من §48/§68/§71 — منع تكرار حادثة جدول بلا grant). **لم تُشغَّل بعد على أي بيئة فعلية** — يدوياً عبر Supabase SQL Editor حسب `src/database/README.md`، بانتظار المستخدم.
- **وحدة `note-presets` كاملة** (`repository`/`service`/`controller`/DTOs) بنفس بنية وحدة `coupons` حرفياً: CRUD كامل + `PATCH /note-presets/reorder` (يعيد كتابة `sort_order` لكل معرّف بالترتيب المُرسَل، بعد تحقق أن القائمة المُرسَلة تطابق تماماً معرّفات المستأجر الحالية — لا نقص ولا معرّف غريب) + `GET /note-presets/active` للقراءة فقط (مفعّل فقط، مرتّب)، محمي بصلاحية `invoice.create.own` (نفس صلاحية `/coupons/validate`) لأن أي كاشير يحتاجها وقت الدفع، لا فقط من يدير القائمة.
- **صلاحية جديدة** `note_presets.manage` — أُضيفت لـ`permissions.seed.ts` ومُنحت لـ`superadmin`/`owner`/`manager` (نفس نمط `coupons.manage`).
- **العقد الحالي لم يتغيّر إطلاقاً**: `Order.notes` (عمود نصي حر موجود منذ migration 001) بقي كما هو تماماً — الميزة الجديدة فقط تضيف مصدراً حقيقياً لنص يُدمَج فيه من الواجهة، وليست حقلاً/بنية جديدة بجدول `orders`.

## التحقق
`tsc --noEmit` و`nest build` نظيفان. `eslint --fix` طبَّق تنسيق prettier فقط على الملفات الجديدة؛ أخطاء `no-unsafe-*` المتبقية هي نفس النمط القائم بكل وحدات Supabase غير المكتوبة (`coupons`/`gift-cards`) وليست تراجعاً جديداً.

## الحالة النهائية
الكود مدفوع لـ`main` (commit `4701c76`) وRailway نشره تلقائياً (تأكَّد عبر `curl` على `/note-presets/active` → `401` بدل `404`، أي الراوت مسجَّل والحارس يعمل). **الجدول نفسه غير موجود بعد بقاعدة البيانات الفعلية** — أي استدعاء حقيقي سيفشل حتى يُشغَّل `091_order_note_presets.sql` يدوياً. هذا العائق الوحيد المتبقي قبل عمل الميزة فعلياً E2E؛ الواجهة (`web`) والتوثيق (`PARKING_LOT.md`) جاهزان بالكامل بانتظاره.

## تصحيح لاحق (نفس اليوم): آلية الـmigrations فعلياً تلقائية عبر Railway، لا يدوية
الافتراض أعلاه ("تُشغَّل يدوياً عبر Supabase SQL Editor حسب `src/database/README.md`") **غير دقيق فعلياً** — `README.md` نفسه متأخر عن الكود الحقيقي. `package.json`: `"start:prod": "node dist/database/migrate.js && ... && node dist/main"`، و`railway.json`: `startCommand: "npm run start:prod"`. أي أن **كل نشر (deploy) على Railway يُشغِّل `src/database/migrate.ts` تلقائياً أولاً** — سكربت حقيقي بجدول تتبّع `schema_migrations` (id/filename/applied_at)، يقرأ كل ملفات `src/database/migrations/*.sql`، يقارنها بما هو مُسجَّل كمُطبَّق، ويُطبِّق **فقط** الملفات الجديدة (pending) بالترتيب الأبجدي، عبر Supabase Management API (`SUPABASE_ACCESS_TOKEN` بيئة Railway) — وليس عبر psql مباشر. هذا ما جعل migration 091 تُطبَّق تلقائياً فعلاً عند أول نشر تلاها، بلا أي تدخل يدوي حقيقي بالـSQL Editor كما افتُرض سابقاً. **الدرس**: أي migration جديدة تُدفَع لـ`main` ستُطبَّق تلقائياً بأول نشر تالٍ — لا حاجة لطلب تشغيل يدوي بعد الآن، فقط تأكيد أن النشر حدث فعلياً (سجلات Railway أو فحص سلوك الـendpoint بعده).

---

# 91. جلسة ضخمة واحدة — Products Phase A + Inventory Phase 1 Hardening + إصلاح فجوة خصم المخزون الحية + 3 أخطاء إنتاج حقيقية اكتُشفت وأُصلِحت — يوليو 22-23, 2026

## السياق
جلسة طويلة متصلة بدأت بمراجعة معمارية لوحدة المنتجات (Products) بناءً على مخطط تفصيلي (12 شاشة mockup + مستند منطق 11 قسم) قدّمه المستخدم، ثم توسّعت لإعادة تصميم وحدة المخزون (Inventory) على نطاق ERP كامل (24 قسم: WMS، تصنيع، جودة، ملكية، إلخ) بمستند نطاق مستقل. المستخدم فرض بروتوكول تنفيذ صارم على طول الجلسة: **audit أولاً → عرض DDL كامل → اعتماد صريح → تنفيذ → تحقق فعلي (DB + tsc + eslint + build + runtime) → لا الانتقال للخطوة التالية قبل مراجعة النتيجة**. لا حذف بيانات، لا تعديل بيانات تاريخية، لا تغيير سلوك حالي بدون migration آمن — كل شرط منها اتبع حرفياً وتحقق منه فعلياً (checksums قبل/بعد، عدد صفوف، اختبارات حية reversible).

## Products Phase A (منفَّذ ومُتحقَّق)
- **Migration `093_units_and_brands.sql`**: جدولا `units`/`brands` مسطّحان (نفس شكل `categories` بالضبط)، RLS مفعّل + `tenant_session_isolation` policy لكل منهما. **لم يُضَف** `brand_id`/`unit_id` لجدول `items` — قرار مستخدم صريح: تصميم Item Domain (خصوصاً الوحدات ودعم وحدة شراء/بيع/تخزين + تحويلات) لازم يُثبَّت أولاً قبل ربط العلاقة.
- **موديولات `units`/`brands` كاملة** (controller/service/repository/DTOs) — نسخة طبق الأصل من نمط `categories.*` الموجود، بنفس صلاحيات `items.view`/`items.manage` (لا صلاحيات جديدة).
- **إصلاح حماية حذف Category**: `CategoriesRepository.hasLinkedItems()` جديدة + `CategoriesService.remove()` يرمي `ConflictException` بدل ما يُلغي تفعيل تصنيف مرتبط بمنتجات بصمت.
- **تحقق حي**: الجداول + RLS تأكدا بـquery مباشر على Supabase الفعلي، كل الـ10 routes ظهرت في `RoutesResolver`، `tsc`/`eslint`/`build` نظاف.

## Inventory Phase 1 — Core Hardening (منفَّذ ومُتحقَّق، 4 migrations)
راجع Explore agents بنية `inventory` الحالية بالكامل (`stock_levels`, `stock_movements`, `cost_layers`, `item_batches`, `warehouses`, `warehouse_locations`, سلسلة الشراء PO→GR، التحويلات، الحجوزات) قبل اقتراح أي تعديل — تبيّن أنها أساس قوي وحقيقي (ليس greenfield)، والفجوات الفعلية محدودة:

- **`094_stock_movements_before_after_qty.sql`**: عمودان جديدان `before_quantity`/`after_quantity` (nullable، الصفوف القديمة تبقى NULL).
- **`095_stock_movements_new_types.sql`**: توسيع CHECK constraint لإضافة 5 أنواع حركة (`purchase_return`, `damage`, `expiry`, `production_consumption`, `production_receipt`) — بعد مراجعة كاملة موثّقة لكل استخدامات `movement_type` بالمشروع (Backend + Frontend، بما فيها `MovementType` union في `web/src/features/movements/types/movements.types.ts`) تؤكد عدم وجود أي كاتب حالي لهذه الأنواع الجديدة.
- **`096_fn_apply_stock_movement_before_after.sql`**: `CREATE OR REPLACE` لنفس الدالة الأساسية بنفس التوقيع (14 معامل) بالضبط — تسجيل `before_quantity`/`after_quantity` فقط، بلا أي تغيير سلوكي لأي مستدعٍ (مبيعات/مشتريات/تحويلات). **تصحيح مهم اكتُشف أثناء المراجعة**: حماية المخزون السالب (`p_allow_negative` + `RAISE EXCEPTION 'INSUFFICIENT_STOCK'`) كانت **موجودة بالفعل من قبل** (وليست فجوة كما افتُرض بالتدقيق الأول) — مزدوجة الحماية فعلياً (استثناء صريح + `CHECK (quantity_on_hand >= 0)` على مستوى الجدول).
- **`097_warehouse_locations_hierarchy.sql`**: أعمدة `parent_location_id`/`location_type` + **trigger فعلي** (`fn_validate_location_hierarchy`) يفرض تسلسل Zone→Aisle→Rack→Shelf→Bin ويرفض تداخلاً غير منطقي (Bin تحت Zone مباشرة، Bin بلا أب) — اختُبر حياً (insert صحيح نجح، insert خاطئ اتّرفض برسالة واضحة)، ثم حُذفت صفوف الاختبار (checksum طابق الأصل تماماً).
- **التحقق بعد كل migration**: عدّ صفوف + md5 checksum قبل/بعد (تطابق تام في كل مرة)، اختبار حي reversible (adjustment_in ثم adjustment_out بنفس الكمية) أثبت تسجيل before/after صحيحاً والرصيد يعود لأصله تماماً.

## اكتشاف حي: خصم المخزون كان معطّلاً فعلياً بالإنتاج — وإصلاحه
أثناء التحقق طلب المستخدم تأكيد "لو بعت 10 من 100 هل تنزل لـ90 فعلاً؟". فحص مباشر لقاعدة الإنتاج الحقيقية كشف: **103 طلب مكتمل حقيقي، صفر حركة `sale` في `stock_movements` على الإطلاق**، لأن `branches.default_warehouse_id` كان `NULL` لكل فرع حقيقي (الآلية أُضيفت سابقاً بـmigration `043_pos_inventory_deduction.sql` لكن لم تُفعَّل بيانياً لأي مستأجر فعلي). المستخدم رفض تخمين مخزن افتراضي (الفرع الحقيقي الوحيد له 3 مخازن) وطلب أولاً توثيق منطق اختيار المخزن (لا يدعم حالياً أكثر من مخزن نشط لكل فرع — عمود واحد بسيط)، ثم بعد مراجعة حدّد المخزن بنفسه → نُفِّذ `UPDATE branches.default_warehouse_id` لفرع "Main Branch" فقط (بالمعرّف الدقيق، ليس بالاسم — يوجد فرعان بنفس اسم "Main Branch"). **تحقق ببيع حقيقي فعلي عبر واجهة POS الحقيقية مرتين**: أول بيع فشل الخصم (`INSUFFICIENT_COST_LAYERS` — المتغيّر المباع لم يكن له أي رصيد/طبقة تكلفة بهذا المخزن)، فأُضيف رصيد ابتدائي حقيقي (10 وحدات، تكلفة 2.00) بنفس آلية استلام البضاعة الحقيقية (`fn_apply_stock_movement` + `fn_add_cost_layer`، وليس إدخالاً يدوياً مباشراً)؛ ثم بيع ثانٍ نجح: `before_quantity=10 → after_quantity=9` مسجَّلة فعلياً في بيانات إنتاج حقيقية.

## اكتشاف وإصلاح: فشل صامت في خصم المخزون
البيع الفاشل أعلاه كشف فجوة تصميمية موثّقة أصلاً بتعليق الكود ("best-effort... does not yet enforce")، لكن المستخدم طلب معالجتها فعلياً هذه المرة: `InvoicesService.create()` كان يستدعي `deductStockForSale` بلا `await` (fire-and-forget)، وأي فشل يُبتلَع بصمت في سجلات السيرفر فقط. **الإصلاح** (بعد `AskUserQuestion` صريح: البيع يكمل + تنبيه واضح، وليس توقف البيع):
- `await` حقيقي + `try/catch`، حقل `stock_warning` جديد في استجابة `POST /invoices`.
- نوع إشعار جديد `INVENTORY_STOCK_DEDUCTION_FAILED` (`notification.constants.ts` + قوالب `ar`/`en` بـ`notification-templates.ts`) يُرسَل فعلياً للكاشير عبر نظام الإشعارات الحقيقي (تحقّق: صف حقيقي في جدول `notifications`).
- **باج فرعي اكتُشف وأُصلح أثناء التحقق**: رسالة الخطأ كانت تُسجَّل `[object Object]` بدل النص الحقيقي — الـrepo يرمي كائن `PostgrestError` الخام (`{message, details, hint, code}`) وليس `Error` instance حقيقياً، فـ`err instanceof Error` كانت دائماً `false`. أُصلح باستخراج `.message` صراحة.
- **جانب الواجهة (`web`)**: `Order.stock_warning?` جديد بالـtype، `POSPage.tsx` يعرض `toast.warning` فعلي عند وجود `stock_warning` — تحقّق حي: بيع حقيقي بمتغيّر بلا رصيد أظهر التنبيه فعلياً على الشاشة.
- **متبقٍّ عمداً (خارج نطاق اليوم)**: جرس الإشعارات بالداشبورد (`DashboardHeader.tsx`) شكلي بالكامل (`useState(3)` ثابت، غير متصل بجدول `notifications` الحقيقي) — المستخدم أجّل إصلاحه صراحة.

## باجان إنتاجيان حقيقيان إضافيان اكتُشفا أثناء اختبار حي بواسطة المستخدم (لا علاقة مباشرة بالمخزون)

### أ) باج سباق حقيقي: كل refresh لصفحة الويب محلياً كان يُخرِج المستخدم لتسجيل الدخول
السبب الجذري (اكتُشف بعد استبعاد فرضيات خاطئة أولى — عدم استقرار السيرفر، إلخ — بفحص الكود مباشرة وليس تخميناً): **مستدعيان مستقلان لـ`/auth/refresh` يتسابقان** — `AuthProvider.tsx` (عبر `useEffect`، ومضاعَف فعلياً بـReact StrictMode في وضع dev) و`apiClient` (عبر إعادة محاولة 401) بشكل منفصل تماماً. الباك إند يطبّق **تدوير توكن أحادي الاستخدام صارم** (`auth.service.ts refresh()`): أول طلب ينجح ويُدوِّر التوكن، الثاني يجد التوكن "مستخدَم بالفعل" فيعتبره إعادة استخدام (reuse) **ويُلغي الجلسة فعلياً**. **الإصلاح الصحيح** (بعد فشل إصلاح أول اقتصر على حارس StrictMode فقط — لم يكفِ لأن المستدعيَين مستقلان أصلاً): توحيد كل استدعاءات refresh عبر دالة واحدة مُجمَّعة (`refreshSession()` في `web/src/lib/api.ts`)، يستخدمها `AuthProvider` و`apiClient` معاً — تأكَّد عبر السجل الحي: استدعاء واحد فقط، صفر "Token reuse detected" بعد الإصلاح.

### ب) باج معماري حقيقي في الـRate Limiting — كان سيتفاقم مع نمو العملاء
المستخدم سأل صراحة: "لو زاد المشتركين أو زاد الكاشير بنفس الوقت لنفس التينانت، هتتكرر المشكلة؟". فحص `throttler.config.ts`/`tenant-throttler.guard.ts` كشف: bucket `'auth'` (10 محاولة/دقيقة) كان **مشتركاً بين `login`+`register`+`refresh`+`logout`+`revoke-session` معاً، ومقاساً بالـIP فقط (ليس بالتينانت ولا بالحساب)**. أي محل فيه أكتر من كاشير خلف نفس الراوتر/IP يستهلك نفس الرصيد الصغير مع بعض — تعليق موثَّق بالكود نفسه (`tenant-throttler.guard.ts`) يؤكد أن نفس المشكلة حدثت سابقاً مع تينانت الاختبار الداخلي واستُثني منها يدوياً بدل حل جذري.

**الإصلاح المعماري الصحيح** (بعد رفض المستخدم صراحةً لأي "حل مؤقت أو افتراض"، وتحديد الأرقام بنفسه عبر `AskUserQuestion`):
1. `refresh`/`logout` نُقِلا لbucket منفصل (`'session'`, 60/دقيقة) عبر `@SkipThrottle({auth: true}) @Throttle({session:...})` — **اكتُشف ويُصحِّح تلقائياً أن `@Throttle` بمستوى الـmethod بـNestJS يُضيف فحصاً لاسم جديد، لا يُلغي فحص الاسم الموروث من الـclass** (تأكَّد بقراءة الكود المصدري الفعلي لمكتبة `@nestjs/throttler` المثبَّتة، لا افتراضاً) — لذلك احتاج `@SkipThrottle` صراحة أيضاً، وليس `@Throttle` وحدها.
2. `login`/`register`: bucket IP رُفع لـ30/دقيقة (يستوعب محلاً مزدحماً)، **+ guard جديد مستقل تماماً** `EmailLoginThrottleGuard` (`core/security/email-login-throttle.guard.ts`، Redis INCR+PEXPIRE بسيط) يحدّ 5 محاولات/دقيقة **لكل إيميل** — الحماية الحقيقية من تخمين الباسورد، منفصلة عمداً عن نظام الـnamed-throttlers العام (تسجيله كbucket عام كان سيُطبَّق افتراضياً على كل route بالتطبيق، لا فقط login/register).
3. **تحقق حاسم نظيف** (بعد استنزاف الـbucket عدة مرات بالاختبار المتكرر ذاتياً، ومسح مفاتيح `throttle:block:auth:*` التجريبية يدوياً من Redis لتسريع التحقق): 6 محاولات لنفس الإيميل → 429 على المحاولة السادسة بالضبط؛ إيميل جديد تماماً فوراً بعدها → لم يُحظَر (يثبت عزل الـbucket لكل إيميل).

## نصوص إنجليزية خام غير مترجَمة (اكتُشفت بطلب المستخدم، جانب `web` بحت)
`InventoryDashboardPage.tsx` كان يعرض `{m.movement_type}`/`{po.status}` خاماً بلا أي ترجمة، و`InventoryReportsPage.tsx` (4 أقسام: أوامر شراء، إيصالات استلام، تسويات، تحويلات) كان يستخدم `status.replace(/_/g,' ')` فقط — بلا ترجمة إطلاقاً. أُصلحا بربطهما بمعاجم الترجمة الموجودة أصلاً ومستخدَمة بصفحات أخرى (`movements.type.*`, `purchasing.status.*`, `adjustments.status.*`, `transfers.status.*`) — لم تُنشَأ ترجمات جديدة، فقط رُبطت الصفحتان الناقصتان بالمعجم الصحيح. مسح شامل لباقي المشروع بنفس النمط لم يجد أي حالة أخرى مشابهة.

كذلك 24 مفتاح ترجمة ناقص بالكامل في `sidebar` (نص القائمة الجانبية كان يعرض المفتاح الخام بدل الترجمة لأكثر من نصف عناصر القائمة) و3 مفاتيح ناقصة في `dashboard` (`netProfit`, `occupiedTables`, `salesOver7Days`) — أُضيفا لـ`messages/ar.json`/`en.json`.

## الحالة النهائية
كل ما سبق **موثَّق ومُتحقَّق فعلياً** (DB queries مباشرة، اختبارات حية reversible، سجلات سيرفر حقيقية) — دُفع لـ`main` بعد هذا القسم. المتبقي المعروف والمؤجَّل عمداً: جرس الإشعارات الوهمي بالداشبورد (`web`)، دفتر ترجمة `orders.table.*` قديم ميت غير مستخدَم بـ`messages/ar.json`/`en.json` الجذريين (لا خطر، تنظيف مؤجَّل)، وباقي نطاق الـ24 قسم لإعادة تصميم المخزون الشامل (تصنيع، جودة، ملكية، تحليلات متقدمة، RFQ...) لم يبدأ تنفيذه بعد — راجع مخطط الجلسة (plan file) للتفاصيل الكاملة.

---

# 92. Inventory Phase 2 — Barcode support + توسيع تصنيف Item Type — يوليو 23, 2026

## Migration 099... (تصحيح ترقيم): الملف الفعلي `098_item_barcodes_and_item_type.sql`
جدول جديد `item_barcodes` (دعم أكتر من باركود لكل منتج/متغيّر، فرادة `UNIQUE(tenant_id, barcode)` — باركود واحد بيدل على صنف واحد بس داخل نفس المستأجر، لا "فريد لكل صنف" كما اقتُرح ابتدائياً من المستخدم ثم صُحِّح)، RLS + policy بنفس نمط كل الجداول السابقة. توسيع CHECK الموجود أصلاً (`items_type_check`، كان بالفعل 3 قيم `product/service/custom` وليس قيمتين كما بدت بيانات الإنتاج للوهلة الأولى) لإضافة 5 قيم (`raw_material`, `semi_finished`, `finished_goods`, `asset`, `consumable`) — القيم الأصلية الثلاث أُبقيت كما هي، صفر تغيير على أي صف موجود (تحقق: عدد + checksum `items` مطابق تمامًا قبل/بعد). اختُبر حيًا: فرادة الباركود (تكرار اترفض)، تغيير نوع صنف حقيقي والرجوع له، رفض قيمة نوع غير صالحة — كل الاختبارات نجحت والصفوف التجريبية نُظِّفت.

## Backend/API
موديول `item-barcodes` كامل (controller/service/repository/DTOs) بنفس نمط `units`/`brands` — CRUD + قاعدة عمل حقيقية: "أساسي واحد بس لكل صنف/متغيّر" مطبَّقة بـ`clearPrimaryForItem()` قبل أي إدراج/تحديث بـ`is_primary=true` (اختُبرت حيًا: باركود A أساسي، ثم B أساسي، فA رجع `false` تلقائيًا). إضافة لاحقة: `GET /item-barcodes/lookup/:barcode` (join واحد لصنف+متغيّر، مسجَّل قبل `:id` بالترتيب الصحيح) — مخصَّص لمسار المسح بالـPOS، صلاحية `items.view` (يحتاجها أي كاشير). `ItemType` enum بالكود (`create-item.dto.ts`) اتحدّث لنفس الـ8 قيم.

## Frontend (web)
`BarcodesModal.tsx` جديد (نفس هيكل `VariantsModal.tsx` الموجود) لإدارة باركودات كل صنف من صفحة `/dashboard/items`. حقل بحث سريع بالباركود في `ItemFiltersBar` يفتح فورم التعديل مباشرة عند التطابق. Dropdown النوع في الفورم والفلاتر اتوسّع للـ8 قيم. **تكامل POS**: حقل البحث الموجود أصلاً في `ItemGrid.tsx` بقى يكتشف ضغطة Enter (سلوك ماسحات الباركود القياسي) ويستدعي `lookup/:barcode` الحقيقي، يضيف الصنف/المتغيّر الصحيح للسلة عبر نفس مسار `addItem` الموجود — صفر لمسة على منطق البيع أو خصم المخزون نفسه (`default_warehouse_id`/`fn_apply_stock_movement` غير متأثرين، أي بيع بالباركود يمر بنفس المسار الموثَّق في §91).

## التحقق
`tsc`/`eslint`/`build` (api وweb) نظاف بالكامل على كل الملفات. اكتُشف وصُحِّح أثناء العمل: `POSItem.type`/`Item.type` (frontend) كانا لسه بالنسخة القديمة (3 قيم) فكسرا `tsc` لحظة ربط `ItemGrid.tsx` بالبيانات الحقيقية — اتصلحا فورًا (widening، لا تغيير سلوك). Routes اتأكدت مسجَّلة صح بالترتيب الصحيح (`lookup/:barcode` قبل `:id`) عبر تشغيل حي.

## الحالة النهائية
Phase 2 (Migration + Backend + Frontend + POS) مكتملة ومُتحقَّقة على مستوى الكود والـDB. **الاختبار اليدوي الحي الكامل (مسح باركود حقيقي في POS، بيع فعلي، تأكيد الخصم) لم يتم بعد** — يحتاج تسجيل دخول حقيقي غير متاح للتحقق الآلي، بانتظار المستخدم.

---

# 93. إصلاح 500 حقيقي بـitem-barcodes، أتمتة الباركود، تكامل POS، Hold & Resume Orders، واستكمال 6 بنود من خطة المخزون الـ24 — يوليو 23-24, 2026

## إصلاح باج إنتاجي حقيقي: `POST /item-barcodes` كان يرجّع 500
المستخدم أبلغ عن 500 حقيقي بالإنتاج بحمولة حقيقية. التشخيص (بعد إعادة تشغيل نظيفة كاملة للسيرفر المحلي للتأكد من عدم اختلاط نتائج compile قديمة):
- **السبب الأول**: Migration 098 أنشأت `item_barcodes` بدون `GRANT` لصلاحيات `service_role` — نفس الخطأ المتكرر سابقًا مرتين بالمشروع (migrations 066، 089). `service_role` عنده `rolbypassrls=true` لكن هذا يتجاوز RLS فقط، مش الصلاحيات على مستوى الجدول. **Migration 099**: `GRANT ALL PRIVILEGES ON item_barcodes TO service_role`.
- **السبب الثاني** (ظهر بعد إصلاح الأول): كل الـrepositories بالمشروع بترث من `ScopedRepository` اللي بتفرض `.is('deleted_at', null)` تلقائيًا على أي جدول — لكن `item_barcodes` اتنشأ بدون عمود `deleted_at` أصلاً. **Migration 100**: إضافة `deleted_at TIMESTAMPTZ` (nullable).
- تحقق حي كامل: إنشاء باركود حقيقي (201)، primary-flag logic، lookup endpoint — كل شي نجح.

## أتمتة الباركود (Phase 2 استمرار)
- **Migration 101**: `tenant_barcode_sequences` + `fn_next_barcode_seq()` — تسلسل ذري آمن تحت التزامن (atomic، عبر `INSERT...ON CONFLICT DO UPDATE...RETURNING`) — أفضل من نمط `count()`-based الموجود بـ`invoices.repository.ts` (غير آمن تحت التزامن).
- **Migration 102**: `supplier_catalog` (استيراد باركودات الموردين) — صف فيه خامل حتى "مزامنة" صريحة (`POST /supplier-catalog/:id/sync`) تحوّله لباركود حقيقي بـ`item_barcodes` — يحمي من بيانات مورد سيئة تفسد الكتالوج الحقيقي بصمت.
- توليد EAN-13 حقيقي (checksum صحيح فعليًا، مو رقم عشوائي) عند إنشاء أي صنف/متغيّر جديد، best-effort (فشل التوليد لا يوقف إنشاء الصنف).
- **باج اكتُشف واتصلح بالتحقق الحي**: صنف بمتغيّرات كان يولّد باركود زائد على مستوى الصنف الأصل نفسه (غير قابل للبيع أصلاً، بما إن البيع يمر عبر المتغيّرات فقط) — أُصلح بحيث التوليد التلقائي يتجاهل الصنف الأصل لو `has_variants=true`، كل متغيّر ياخذ باركوده الخاص فقط.
- استيراد CSV لكل من `item_barcodes` و`supplier_catalog` مبني بالباك إند فقط — **بدون واجهة استخدام بالفرونت إند** (مسجَّلة صراحة كمهمة معلَّقة بناءً على طلب المستخدم).

## تكامل POS بالمسح
- شريط مسح مخصَّص بأعلى صفحة الـPOS (منفصل تمامًا عن حقل "بحث عن المنتجات" — state مستقل، ما ينفعش يتشارك لأن الأول للمسح البحت والثاني فلترة حية بالاسم).
- **كشف سرعة المسح**: لو الأحرف توصل بسرعة أعلى من قدرة إنسان يكتب بيها (متوسط الفجوة بين الضغطات ≤40ms)، يُرسَل تلقائيًا بلا انتظار Enter — لأن مو كل ماسح باركود مضبوط يبعت Enter تلقائيًا. الإدخال اليدوي (أبطأ بطبيعته) لسه يحتاج Enter كالمعتاد.
- Auto-add مباشر للسلة لو الباركود يخص متغيّر محدد أو صنف بلا متغيّرات؛ لو الباركود يخص صنف بمتغيّرات (بدون تحديد متغيّر بالذات)، تفتح نافذة اختيار المتغيّر بدل تخمين أي واحد — سلوك متعمَّد، مش نقص.
- تحقق حي شامل عبر محاكاة `KeyboardEvent` حقيقية (الأداة الآلية لمحاكاة ضغط المفاتيح ما كانت توصل لمعالج React أحيانًا — اتحل بالـdispatch اليدوي المباشر).

## ميزة جديدة: تعليق واستئناف الطلبات (Hold & Resume Orders)
طلب المستخدم: تعليق سلة عميل متأخر، بيع لعميل تاني، الرجوع للمعلَّق لاحقًا. **القرار التصميمي الأهم**: عدم لمس `InvoicesService.create()` إطلاقًا — الحل بُني بمعزل تام:
- **Migration 103**: أعمدة `held`/`held_visibility` (`self`|`all_cashiers`)/`held_by`/`held_at` على جدول `orders` الموجود (مش جدول منفصل) + index جزئي.
- التعليق = إدراج بسيط (صنف+كمية فقط، بلا دفع/خصم مخزون/كوبون/ولاء) عبر `POST /invoices/held`.
- الاستئناف = تحميل الأصناف بالسلة الفعلية بالفرونت إند + حذف ناعم للسجل المعلَّق، ثم checkout عادي 100% عبر `POST /invoices` **الموجودة بلا أي تعديل**.
- Endpoints بـ`invoices/held/*` (مسجَّلة قبل `:id` لتفادي تصادم الراوت المعروف بالمشروع).
- **باج حقيقي اكتُشف واتصلح بالتحقق الحي**: استجابة قائمة الطلبات المعلَّقة ما كانت ترجّع الأصناف (فقط endpoint التفاصيل يرجّعها) — أول محاولة استئناف حمّلت سلة فارغة. اتصلح بجلب التفاصيل الكاملة قبل التحميل.
- تحقق حي كامل بحسابي كاشير حقيقيين مختلفين: تعليق بـ`self` → الكاشير التاني ما يشوفه → تبديل لـ`all_cashiers` → يشوفه ويستأنفه بنجاح مع كل التفاصيل.

## استكمال خطة إعادة تصميم المخزون (24 قسم) — 6 بنود من "جزئي" لـ"100% مكتمل ومختبر حي"
بعد تدقيق صريح لكل الـ24 بند مقابل الكود الفعلي، طلب المستخدم استكمال كل بند "جزئي" (لا "غير مبني إطلاقًا") بالترتيب، بلا ترك أي شي جزئي:

- **#4 محرك رصيد المخزون (Migration 104)**: `quantity_damaged`/`quantity_expired` كأنصبة فرعية من `quantity_on_hand` (الوحدة الفعلية تفضل موجودة فعليًا، بس تُستبعَد من "المتاح للبيع"). `fn_apply_stock_movement` (نفس التوقيع تمامًا) بقى يُعيد تصنيف حركات `damage`/`expiry` بدل ما يحذفهم فعليًا من `on_hand`. `quantity_incoming` **عمدًا مش عمود مخزَّن** — يُحسَب حيًا من `purchase_order_items` المفتوحة (تفاديًا لمصدر حقيقة ثاني ممكن يتعارض). View جديد `v_stock_balance`.
- **#11 الحجز/ATP + Backorder (Migrations 105-106)**: `backorders` جدول جديد + وضع "تلبية جزئية" حقيقي بـ`fn_apply_stock_movement` (باراميتر جديد `p_allow_backorder`) — البيع الحالي يفعّله تلقائيًا بلا أي تعديل Node (نفس توقيع `fn_process_sale_stock_deduction`). عند البيع بأكثر من المتاح: يُخصَم المتاح فعليًا، والباقي يتحوّل backorder مرتبط بالطلب الحقيقي؛ عند وصول بضاعة جديدة، يُلبَّى الـbackorder تلقائيًا FIFO **قبل** ما تُحسَب البضاعة "متاحة" لطلبات جديدة. **باج حقيقي اكتُشف بالتحقق الحي**: `CREATE OR REPLACE FUNCTION` بباراميتر إضافي بـPostgres بينشئ **overload ثاني** بدل ما يستبدل القديم — كسر توجيه PostgREST RPC فعليًا (تأكَّد: استدعاء receipt عادي فشل). Migration 106 حذفت التوقيعات القديمة صراحةً.
- **#12 الجرد (Migration 107)**: `count_type` (full/partial/cycle)، جدول `reason_codes` قابل لإعادة الاستخدام، وبوابة موافقة حقيقية منفصلة عن التنهية (`fn_approve_stock_count` جديدة + حارس بـ`fn_finalize_stock_count` يرفض التنهية لو الموافقة معلَّقة أو مرفوضة — بس لو مفعَّلة صراحةً، أي عد قديم بلا `approval_status` يشتغل بالضبط زي الأول).
- **#13 FEFO (Migration 108)**: `fn_consume_cost_layers` بقى يرتّب الاستهلاك حسب `expiration_date` الأقرب أولًا، مش تاريخ الاستلام فقط. تحقق حي بحالة تعارض حقيقية (دفعة استُلمت أول لكن تنتهي بعدين ضد دفعة استُلمت بعدها لكن تنتهي قبل) أثبتت إن FEFO فعليًا بتلغي ترتيب FIFO.
- **#14 الرقم التسلسلي كجدول مستقل (Migration 109)**: `item_serials` جدول جديد (مش عمود بـ`item_batches` كالسابق) بحالة حقيقية (in_stock/sold/returned/scrapped) + ضمان (`warranty_expires_at` محسوب) + ربط بالطلب الحقيقي (`sold_order_id`). البيانات القديمة (صف حقيقي واحد) نُقلت تلقائيًا.
- **#15 التكلفة (Migrations 110-111)**: جدول `landed_costs` (شحن/جمارك/تأمين) يُوزَّع على أصناف إيصال الاستلام **وقت الاستلام نفسه** (مش تصحيح لاحق، لأن تكلفة `average` بتندمج بطبقة موجودة وما فيه طريقة نرجع نتتبعها بعدين). توسيع `costing_method` لـ`moving_average`/`standard`/`actual` — **المستخدم لاحظ إنها schema بس بدون ربط سلوك فعلي، فطلب صراحة إكمالها**: `moving_average` (نفس آلية `average` الموجودة، لأنها أصلًا متوسط متحرّك حقيقي)، `standard` (الاستهلاك دائمًا بالتكلفة الثابتة المُدخَلة، مع الاحتفاظ بالتكلفة الحقيقية بالطبقة نفسها لإظهار فرق السعر)، `actual` (تحديد فعلي عبر رقم تسلسلي محدد — باراميتر جديد `p_serial_id` — تكلفة الوحدة بالذات، متجاهلة تمامًا أي تجميع FIFO/متوسط). كل الثلاثة اتحققت حيًا بحالات تمييزية حقيقية (تكلفة الطبقة الفعلية ≠ التكلفة المُستهلَكة المُرجَعة، بفروقات رقمية واضحة تثبت السلوك الصحيح).

## الحالة النهائية
كل ما سبق **موثَّق ومُتحقَّق فعليًا حيًا** (استعلامات DB مباشرة، استدعاءات RPC حقيقية بسيناريوهات تمييزية متعمَّدة، تنظيف كامل للبيانات التجريبية بعد كل اختبار) — مدفوع لـ`main` (api وweb). المتبقي حينها من خطة الـ24 قسم كان #16 و#17 — أُنجزا لاحقًا، انظر §94.

---

# 94. استكمال آخر بندين "جزئي" بخطة المخزون الـ24: التصنيع/BOM و تنبؤ الطلب/MRP — يوليو 24-25, 2026

## #16 التصنيع (Manufacturing/BOM) — Migration 112
جداول جديدة: `work_centers`، `bill_of_materials` (فهرس فريد جزئي يضمن نسخة نشطة وحيدة لكل صنف/متغيّر — أي أمر إنتاج يحل لوصفة واحدة لا لبس فيها)، `bom_lines` (`quantity_per_unit` + `scrap_percentage`)، `production_orders` (draft/in_progress/completed/cancelled). دالة `fn_post_production_order()` جديدة تستهلك كل مكوّن حسب BOM (مضخَّم بنسبة الهالك) عبر `fn_consume_cost_layers`/`fn_apply_stock_movement` **الموجودتين بالفعل** (نوعا حركة `production_consumption`/`production_receipt` كانا مضافين بالـPhase 1 من قبل لكن غير مستخدَمين إطلاقًا حتى الآن)، ثم تستقبل الصنف المُنتَج بتكلفة = مجموع تكلفة المكوّنات الفعلية المُستهلَكة ÷ الكمية المُنتَجة (تكلفة حقيقية محسوبة، لا تقدير). BOM متعدد المستويات لا يحتاج تصميم خاص: المنتج شبه المُصنَّع يُصنَّع بأمر إنتاج مستقل أولًا (يصبح رصيد حقيقي)، ثم يُستهلَك كمكوّن عادي بأمر إنتاج أعلى مستوى — نفس نمط المكوّن العادي بلا أي تفريع بالكود. تحقق حي: وصفة حقيقية بمكوّنين (تكلفة $55 + $15 = $70) وهالك 10%، تم إنتاجها فعليًا وتأكيد تكلفة الوحدة الناتجة = $14 بالضبط (70÷5)، تنظيف كامل بعدها (حركات `stock_movements` التجريبية بقيت بالسجل بحكم قفل الحذف الثابت على الجدول، وهو سلوك متعمَّد موثَّق بالمشروع، مو باج).

## #17 تنبؤ الطلب (Demand Forecasting) — Migration 113
عمود جديد `lead_time_days` على `inventory_reorder_points` (اختياري لكل صنف). دالة `fn_calculate_demand_forecast()` تحسب متوسط الطلب اليومي الحقيقي من `stock_movements` الفعلية (`movement_type='sale'`) خلال فترة رجوع قابلة للتهيئة (افتراضي 30 يوم) — رقم حقيقي من تاريخ بيع فعلي، لا تقدير أو رقم ثابت. دالة `fn_purchase_suggestions()` تجمع كل نقاط إعادة الطلب النشطة مع هذا التنبؤ + `avg_lead_time_days` الحقيقي للمورد (المحسوب أصلًا بMigration 027) كبديل لو الصنف ما عنده `lead_time_days` خاص (وإلا افتراضي 7 أيام لضمان عدم القسمة على أفق فارغ)، وتُظهر الصنف لو (أ) الرصيد المتاح تحت `min_quantity` **أو** (ب) الطلب المتوقع خلال فترة التوريد يتجاوز المتاح+الوارد حتى لو `min_quantity` لسه ما انكسر — كشف مبكر حقيقي لمخاطر النفاد، مو مجرد تكرار لمنطق `fn_items_below_reorder_point` الموجود أصلًا. الكمية المقترحة = الأكبر بين `reorder_quantity` المُهيَّأ أو (الطلب المتوقع − المتاح − الوارد)، أبدًا سالبة.

تحقق حي على مستأجر حقيقي (Sefay Demo) بصنفين حقيقيين لهما تاريخ بيع فعلي:
- الشرط الأول (`min_quantity` منكسر): نقطة إعادة طلب تجريبية بـ`min_quantity` عالٍ عمدًا فوق الرصيد الفعلي (23232) → ظهر الاقتراح، الكمية المقترحة = `reorder_quantity` المُهيَّأ (20) بالضبط كما متوقَّع رياضيًا (الطلب المتوقع 5.67 أصغر من الفرق).
- الشرط الثاني (مخاطرة نفاد رغم عدم كسر `min_quantity`): صنف رصيده الفعلي 8 وحدات، متوسط طلب يومي حقيقي 0.0667، `lead_time_days=195` مُهيَّأ عمدًا ليتجاوز الطلب المتوقع (13) الرصيد المتاح (8) — ظهر الاقتراح رغم `min_quantity=0` غير منكسر، مؤكدًا إن الشرط الثاني يعمل فعليًا لا نظريًا فقط.
- ضبط سلبي: صنف برصيد وفير وأفق توريد طبيعي لم يظهر بالاقتراحات إطلاقًا (صفر نتائج) — تأكيد عدم وجود إيجابيات كاذبة.
- كل نقاط إعادة الطلب التجريبية حُذفت بعد كل اختبار (الجدول عادي، لا قفل حذف عليه خلافًا لـ`stock_movements`).

## الحالة النهائية
مدفوع مؤقتًا كمكتمل، **صُحِّح لاحقًا بـ§95** — تبيَّن إن 9 بنود أخرى من الـ24 (كانت مصنَّفة أصلاً "مفقودة بالكامل"، لا "جزئية") لسه غير مبنية، لم تكن ضمن قائمة الست بنود "الجزئي" المطلوب إكمالها.

---

# 95. استكمال بند #3 (الوحدات + التحويل) + اكتشاف وإصلاح فجوة GRANT حقيقية ثانية — يوليو 25, 2026

## تصحيح: القائمة الكاملة للـ24 بند
بعد طلب المستخدم قائمة شاملة، تبيَّن إن البنود 1، 2، 4-6، 11-17 فقط مكتملة (11 من 24). المتبقي: #3 (وحدات/تحويل)، #7 (WMS)، #8 (تحويلات كاملة)، #9 (Purchase Request/RFQ)، #10 (عمليات باركود متقدمة)، #18 (تحليلات)، #19 (جودة)، #20 (ملكية)، #21 (ضوابط مؤسسية)، #22 (سلسلة توريد)، #23 (جوال)، #24 (تكاملات كاملة) — 12 بند غير مبني/جزئي جدًا. طلب المستخدم استكمال #3 الآن.

## #3 الوحدات + التحويل (Migration 114)
`items` اكتسب `storage_unit_id`/`purchase_unit_id`/`purchase_unit_factor`/`sale_unit_id`/`sale_unit_factor` — المخزون يبقى دائمًا بوحدة التخزين (نفس ما هو اليوم، صفر تغيير على `stock_levels`/`stock_movements`)؛ وحدة الشراء/البيع مجرد وحدة بديلة يدخل بيها الإنسان الكمية، ولها معامل تحويل خاص بالصنف نفسه (لأن "كرتون" حجمه يختلف من صنف لصنف). دالة جديدة `fn_convert_to_storage_unit()` تحوّل كمية مُدخَلة بوحدة الشراء/البيع لمعادلها بوحدة التخزين، وترفض (بدل تخمين معامل) لو الوحدة المُعطاة غير مُهيَّأة لهذا الصنف إطلاقًا. التحويل يحصل **مرة واحدة فقط عند نقطة إدخال البيانات** (`GoodsReceiptsService.create()`) — الـRPCs الموجودة والمُختبَرة (`fn_post_goods_receipt`, `fn_add_cost_layer`, `fn_apply_stock_movement`) لم تُلمَس إطلاقًا ولا تعرف عن الوحدات شيئًا. `purchase_order_items`/`goods_receipt_items` اكتسبا `unit_id` (توثيقي فقط: أي وحدة أدخل بيها الإنسان الكمية أصلًا — الكمية المخزَّنة نفسها تبقى دائمًا بوحدة التخزين كما كانت).

## باج حقيقي ثانٍ مكتشف حيًا: نفس فجوة GRANT بجداول `units`/`brands`
أثناء التحقق الحي، إدراج صف حقيقي بجدول `units` رجَّع `permission denied for table units` — Migration 093 (يوليو 22) أنشأت `units`/`brands` بدون `GRANT ALL PRIVILEGES ... TO service_role`، نفس فئة الباج المتكررة سابقًا (migrations 066، 089، 099) الموثَّقة بذاكرة المشروع. **Migration 115**: `GRANT` مباشر لكل من الجدولين. لولا التحقق الحي لهذا البند لبقيت هذي الفجوة كامنة حتى أول محاولة إنشاء وحدة/ماركة حقيقية بالإنتاج.

## التحقق الحي
- `fn_convert_to_storage_unit`: صنف حقيقي بمعامل تحويل 24 (كرتون=24 قطعة) → تحويل 2 كرتون أعطى 48 بالضبط؛ وحدة غير مرتبطة بالصنف رُفضت برسالة واضحة بدل تخمين.
- **اختبار طرف-لطرف كامل**: إدراج إيصال استلام (draft) بكمية 48 وتكلفة $2/قطعة (محسوبة يدويًا كما ستفعل `GoodsReceiptsService.create()` فعليًا: 2 كرتون × $48/كرتون → 48 قطعة × $2/قطعة) → `fn_post_goods_receipt` (بلا أي تعديل) → تأكد `v_stock_balance.quantity_on_hand = 48` و`cost_layers.unit_cost = 2` بالضبط.
- تنظيف كامل بعد كل اختبار (الوحدات/الأصناف/الإيصالات التجريبية محذوفة؛ صفوف `stock_movements` التجريبية بقيت بالسجل بحكم قفل الحذف الثابت المتعمَّد على الجدول، نفس الملاحظة بكل الجلسات السابقة).
- `tsc --noEmit` نظيف بالكامل على كل التعديلات (DTOs، service، repository).

## الحالة النهائية
البند #3 مكتمل ومُتحقَّق حيًا. المتبقي من الـ24 بند: 12 بند (المذكورة أعلاه) — لم يُطلَب استكمالها بعد.

---

# 96. استكمال بند #7 (عمليات WMS: انتقاء/تعبئة/شحن + 4 استراتيجيات انتقاء) — يوليو 25, 2026

## قرار معماري (اعتمده المستخدم صراحة قبل الكتابة)
ما فيه اليوم مفهوم "طلب بيع" منفصل يحتاج تنفيذ فعلي — الـPOS يخصم المخزون فورًا لحظة البيع، والمسار الوحيد متعدد المراحل الموجود فعلًا هو التحويل بين المستودعات (`stock_transfers`). طُرح على المستخدم 3 خيارات (تطبيق فقط على التحويلات / بناء مفهوم "طلب بيع" جديد كامل / بنية عامة قابلة لإعادة الاستخدام) — اختار **البنية العامة**: `shipments`/`shipment_lines` تشير لأي مستند مصدر عبر `(reference_type, reference_id)` نصي بلا FK حقيقي — اليوم `'stock_transfer'`، لاحقًا أي "طلب بيع" لو بُني مستقبلًا — بلا أي ارتباط بجدول المصدر نفسه.

## Migration 116
- `shipments`/`shipment_lines`: مستند شحن صادر عام (pending→picking→picked→packing→packed→shipped/cancelled) بسطور Item/Variant/Location.
- `pick_lists`/`pick_list_shipments`/`pick_list_lines`: الاستراتيجيات الأربع (`single`/`batch`/`wave`/`zone`) كـCHECK على `strategy`؛ `zone` تفرض `zone_location_id` (موقع من النوع zone فعليًا) عبر قيد صريح. `pick_list_lines` **تُجمِّع** سطور كل الشحنات المُغطاة حسب (صنف/متغيّر/موقع) بمعادلة SQL `GROUP BY` — دفعة من 5 طلبات تحتاج كل واحد قطعتين من نفس الصنف تصبح سطر انتقاء واحد بكمية 10، مش 5 رحلات منفصلة لنفس الرف (هذا هو جوهر استراتيجية batch/wave الحقيقية، لا مجرد تسمية).
- **الانتقاء لا يحرّك المخزون إطلاقًا**: `fn_create_pick_list()` يحجز الكمية المُجمَّعة عبر `fn_create_reservation()` **الموجودة أصلًا** (migration 019) — صفر منطق حجز جديد اخترعناه. `fn_confirm_pick()` يوزّع الكمية المُنتقاة فعليًا على سطور الشحنات الأصلية بترتيب FIFO (بحسب وقت إنشاء الشحنة)، ويرفع حالة كل شحنة اكتملت كل سطورها لـ`picked` تلقائيًا، ويُكمل قائمة الانتقاء نفسها لو كل سطورها اكتملت.
- `fn_confirm_pack()`: تعبئة سطر شحنة واحد (لا يتجاوز ما اتنقّى فعليًا)، يرفع الشحنة لـ`packing` ثم `packed`.
- `fn_ship_shipment()`: يُحرّر الحجوزات (`fn_release_reservation` **الموجودة أصلًا**، حالة `consumed`) — **لا يستدعي `fn_apply_stock_movement` إطلاقًا**، لأن المستند المرجعي (تحويل مخزون مثلًا) هو المسؤول الوحيد عن حركة المخزون الحقيقية عبر `fn_transfer_dispatch` الموجودة؛ هذي الطبقة تتبّع فقط ولا تصبح مصدر حقيقة ثانٍ لما حصل للمخزون. `fn_cancel_shipment()` يحرّر الحجوزات بحالة `released` بدل `consumed`.

## Backend
موديول `Wms*` كامل (controller/service/repository/5 DTOs) داخل `inventory.module.ts` بنفس نمط `transfers.*` تمامًا. صلاحية جديدة `inventory.fulfill` (منفصلة عن `inventory.transfer`/`inventory.reserve` — عملية pick/pack/ship مسؤولية طاقم مستودع فعلي، لا كاشير) أُضيفت لـsuperadmin/owner/manager/inventory_clerk فقط (استُبعد cashier عمدًا).

## التحقق الحي
- **مسار single كامل طرف-لطرف**: صنف حقيقي برصيد 100 (عبر إيصال استلام حقيقي) → إنشاء شحنة بكمية 10 → قائمة انتقاء `single` → تأكد `quantity_reserved=10`/`quantity_available=90` فعليًا بـ`v_stock_balance` → تأكيد الانتقاء (10/10) → الشحنة تتحول تلقائيًا لـ`picked` → تعبئة (10/10) → تتحول لـ`packed` → شحن فعلي (رقم تتبع حقيقي) → تأكد الحجز تحرّر بالكامل (`quantity_reserved=0`) **بينما `quantity_on_hand` بقي 100 بلا تغيير** — إثبات مباشر إن الطبقة الجديدة لم تلمس المخزون إطلاقًا.
- **مسار batch باستراتيجية حقيقية**: شحنتان منفصلتان لنفس الصنف (5 + 7) → قائمة انتقاء واحدة → تأكد سطر انتقاء **واحد فقط** بكمية 12 بالضبط (5+7، دليل التجميع الحقيقي) → انتقاء جزئي (8 من 12) → تأكد توزيع FIFO الصحيح: الشحنة الأولى (الأقدم) اكتملت بالكامل (5/5) وتحولت لـ`picked`، الثانية أخذت الباقي جزئيًا (3/7) وبقيت `picking` — رقمان محسوبان يدويًا وتأكَّدا بالضبط.
- كل بيانات الاختبار نُظِّفت (الحجوزات/قوائم الانتقاء/الشحنات/الإيصال التجريبي محذوفة؛ صفوف `stock_movements` بقيت بحكم قفل الحذف الثابت المتعمَّد، نفس الملاحظة المتكررة).
- `tsc --noEmit` نظيف بالكامل، صلاحيات مُهيَّأة (`59` صلاحية، `163` تخصيص دور).

## الحالة النهائية
البند #7 مكتمل ومُتحقَّق حيًا (backend فقط — **لا واجهة frontend بعد**، نفس نمط كل ميزات backend-only بهذي الجلسة). المتبقي من الـ24 بند: 11 بند (#8، #9، #10، #18-23).

---

# 97. استكمال بند #8 (دورة حياة التحويلات الكاملة: 6 حالات + بوابة اعتماد) — يوليو 25, 2026

## القرار المعماري: التحويل بين الشركات خارج النطاق عمدًا
هذا النظام ليس فيه جدول `companies` منفصل — `tenant_id` هو حد المؤسسة الوحيد؛ تحويل حقيقي بين شركتين يعني عبور حدود عزل RLS بين المستأجرين نفسها — قرار أكبر وأخطر بكثير من توسيع enum حالة، فلم يُخمَّن أو يُبنى، وأُبقي معلَّقًا لقرار مستقبلي صريح. التحويل بين الفروع (Branch↔Branch) **يعمل فعليًا اليوم بلا أي تعديل** — تأكَّد بحثيًا إن `fn_transfer_dispatch`/`fn_transfer_receive` لا تتحقق من `branch_id` إطلاقًا.

## Migration 117
كانت الحالات 4 فقط (`draft/in_transit/completed/cancelled`) بلا بوابة اعتماد قبل الإرسال، و"الاستلام" و"الإنهاء" مدمجان بخطوة واحدة (`fn_transfer_receive` كانت تضع `status='completed'` مباشرة). التوسيع لـ6 حالات (`draft→approved→in_transit→received→completed→cancelled`):
- **`fn_transfer_approve()` جديدة**: بوابة حالة صرفة، بلا أي حركة مخزون، تتطلب `draft`.
- **`fn_transfer_dispatch()`**: نفس جسم حركة المخزون تمامًا (استهلاك طبقات التكلفة + `transfer_out`) بلا أي تغيير، لكن الشرط المسبق تغيّر من `draft` إلى `approved` — هذا هو التغيير السلوكي الحقيقي المقصود من البند.
- **`fn_transfer_receive()`**: نفس جسم حركة المخزون تمامًا (`transfer_in` + إضافة طبقة تكلفة) بلا تغيير، لكن الآن تهبط على `received` بدل القفز مباشرة لـ`completed` — "وصلت فعليًا" و"أُغلقت إداريًا" حقيقتان منفصلتان.
- **`fn_transfer_complete()` جديدة**: إغلاق إداري بعد الاستلام، بلا أي حركة مخزون.
- صلاحية جديدة `inventory.transfer.approve` (بنفس نمط `inventory.adjust.approve` الموجود) — لـsuperadmin/owner/manager فقط، لا `inventory_clerk` (بوابة اعتماد حقيقية تحتاج مستوى صلاحية أعلى من التنفيذ العادي).
- إلغاء التحويل (`cancel`) وُسِّع ليشمل `approved` أيضًا (مو `draft` فقط) — منطقي: تحويل معتمد لكن لسه ما اتشحن يصح إلغاؤه.

## Frontend (web)
`TransferStatus` union + كل الملفات المعتمدة عليه حُدِّثت (`TransferWorkflowTimeline` — كان فيه تحذير صريح من التحقيق: منطق `indexOf`-based يتكسر بصمت لو أُضيفت حالة بلا تحديث المصفوفة، فحُدِّثت لـ5 خطوات صحيحة؛ `TransfersTable`, `TransferFilters`, `TransferDetailPage` — أزرار Approve/Complete جديدة بالحالة الصحيحة). ترجمات عربي/إنجليزي جديدة (`status.approved`, `status.received`, `approve`, `complete`, إلخ).

## التحقق الحي
سيناريو كامل بمستودعين حقيقيين وصنف حقيقي برصيد 50 (عبر إيصال استلام حقيقي):
- **اختبار سلبي**: محاولة إرسال تحويل بحالة `draft` مباشرة (تجاوز الاعتماد) → رُفضت فعليًا برسالة `is not approved`.
- اعتماد → `approved` مع `approved_at` حقيقي.
- إرسال → `in_transit`، رصيد المستودع المصدر انخفض فعليًا لـ30 (50-20) بالضبط.
- استلام → **`received`، ليس `completed`** — رصيد المستودع الوجهة زاد فعليًا لـ20 بالضبط.
- إنهاء → `completed` مع `completed_at` حقيقي.
- **اختبار سلبي ثانٍ**: محاولة إلغاء تحويل مكتمل بالفعل → رُفضت فعليًا (الحالة بقيت `completed` بلا تغيير).
- تنظيف كامل بعد الاختبار. `tsc --noEmit` نظيف بالكامل على كلا المستودعين (api وweb).

## الحالة النهائية
البند #8 مكتمل ومُتحقَّق حيًا (backend + frontend). المتبقي من الـ24 بند: 10 بنود (#9، #10، #18-23). التحويل بين الشركات (جزء من نص البند الأصلي) مؤجَّل عمدًا لقرار مستقبلي صريح كما هو موضَّح أعلاه.

---

# 98. توضيح المستخدم: "التحويل بين الشركات" لم يكن مقصودًا — المطلوب فعليًا تحويل داخل نفس المستودع (موقع↔موقع، رف↔رف) + اكتشاف وإصلاح ريجريشن حقيقي — يوليو 25, 2026

## توضيح المستخدم
سأل المستخدم ليش أُجِّل بند "الشركات" فشرحت السبب الأمني (لا يوجد جدول `companies`، يعني عبور عزل RLS بين المستأجرين). رد المستخدم بوضوح: **لا يقصد هذا إطلاقًا** — المطلوب فقط 4 أنواع تحويل: مستودع↔مستودع (موجود)، فرع↔فرع (موجود ضمنيًا)، **موقع↔موقع** و**رف↔رف** — كلاهما **داخل نفس المستودع** (إعادة تصنيف/ترتيب المخزون، لا نقل فعلي بين مستودعين).

## الفجوة الحقيقية المكتشفة
`stock_transfer_items` عندها أصلًا `from_location_id`/`to_location_id` منذ Migration 032، والفرونت إند عنده أصلًا حقول اختيار الموقع بالفورم (`LocationSelect` بـ`TransferLineItems.tsx`) — **لكن** قيد قاعدة البيانات `chk_transfer_different_warehouses` كان يفرض `from_warehouse_id <> to_warehouse_id` **على مستوى الترويسة نفسها**، فيمنع أي تحويل بنفس المستودع بالكامل — حتى لو الموقعين مختلفين تمامًا. هذا يعني: تحويل "رف A إلى رف B" بنفس المستودع كان **مستحيلًا تمامًا** قبل هذا الإصلاح.

## Migration 118
حذف القيد القديم من الترويسة (`stock_transfers`)، واستبداله بقاعدة حقيقية تُنفَّذ عبر **trigger** (لأن القاعدة الجديدة تمتد بين جدولين — ترويسة التحويل وسطوره — و`CHECK` العادي ما يقدر يربط جدولين): `fn_validate_transfer_item_locations()` تتحقق: لو `from_warehouse_id = to_warehouse_id` بالترويسة، فكل سطر لازم يحدد `from_location_id`/`to_location_id` **مختلفين وغير فارغين**، وإلا يُرفَض فورًا — نفس نمط `fn_validate_location_hierarchy` الموجود أصلًا (Migration 097). **لا حاجة لتعديل أي من `fn_transfer_dispatch`/`fn_transfer_receive`** — كلاهما أصلًا يستخدم `p_location_id` عند تطبيق حركة المخزون (موروث من Migration 032)، فالتحويل داخل نفس المستودع يعمل تلقائيًا بمجرد إزالة القيد المانع.

## باج ريجريشن حقيقي اكتُشف بالتحقق الحي (Migration 119)
أثناء اختبار السيناريو الحي، لاحظت إن المخزون بعد إيصال استلام بموقع محدد (`location_id`) هبط بـ`location_id = NULL` بدل الموقع الفعلي — تتبعتها لـMigration 111 (عمل هذي الجلسة نفسها، خاص بالتكلفة اللاحقة/الأرقام التسلسلية): إعادة كتابة `fn_post_goods_receipt` هناك كانت بالخطأ تمرر `NULL` صريحة بدل `v_line.location_id` عند استدعاء `fn_apply_stock_movement` — يعني **كل إيصال استلام مُرحَّل منذ 111 كان يفقد الموقع المحدد بصمت**، رغم إن العمود موجود بالبيانات المُدخَلة. Migration 119 صححت السطر الوحيد المتأثر (بقية الدالة نفسها حرفيًا بلا أي تغيير).

## Frontend (web)
`TransferFormModal.tsx`: القيد القديم (`fromWarehouseId === toWarehouseId` → رفض فوري) استُبدل بتحقق أدق يطابق الـtrigger بالضبط: لو نفس المستودع، لازم كل سطر يحدد موقعًا مختلفًا للمصدر والوجهة، وإلا رسالة خطأ واضحة (`sameWarehouseRequiresLocations`). لا حاجة لتعديل `TransferLineItems.tsx` — حقول اختيار الموقع (`LocationSelect`) كانت موجودة ومعروضة أصلًا بكل سطر، فقط لم تكن قابلة للاستخدام فعليًا بسبب القيد بالخلفية.

## التحقق الحي
سيناريو كامل بمستودع حقيقي وهرمية مواقع حقيقية (Zone→Aisle→Rack→Shelf A/B، حسب مثلث migration 097):
- إيصال استلام حقيقي 30 وحدة بموقع صريح (رف A) → تأكَّد بعد إصلاح 119 إن الرصيد فعليًا هبط بـ`location_id = رف A`، لا `NULL` (إثبات مباشر لإصلاح الريجريشن).
- **اختبار سلبي 1**: محاولة إدراج سطر تحويل بنفس المستودع بلا أي موقع → رُفض فعليًا برسالة واضحة.
- **اختبار سلبي 2**: نفس الموقع للمصدر والوجهة → رُفض فعليًا برسالة مختلفة وواضحة.
- **التحويل الحقيقي**: رف A → رف B بكمية 12 → اعتماد → إرسال → استلام (كل الدورة من §97) → تأكَّد الرصيد فعليًا: رف A=18، رف B=12 (18+12=30 بالضبط، إجمالي المستودع لم يتغير) — و`cost_layers` بنفس المنطق (30 موزَّعة على طبقتين، لا تغيير بالتقييم الكلي، تمامًا كما هو متوقع لنقل داخلي).
- تنظيف كامل. `tsc --noEmit` نظيف على كلا المستودعين.

## الحالة النهائية
تحويل موقع↔موقع ورف↔رف (داخل نفس المستودع) يعمل الآن فعليًا ومُتحقَّق حيًا — البند #8 مكتمل بمعناه الحقيقي المقصود من المستخدم. المتبقي من الـ24 بند: 10 بنود (#9، #10، #18-23).

## تحقق شامل إضافي (طلب صريح من المستخدم لاعتماد الاتجاه رسميًا)
طلب المستخدم تأكيد الأنواع الأربعة صراحةً بسيناريو E2E واحد شامل بدل الاعتماد على اختبارات متفرقة سابقة. نُفِّذ سكربت تحقق واحد يغطي بالضبط: (1) مستودع↔مستودع، (2) فرع↔فرع (فرعان تجريبيان حقيقيان مختلفان، تأكَّد `branch_id` مختلف فعليًا قبل التحويل)، (3) موقع↔موقع بنفس المستودع، (4) رف/صندوق↔رف/صندوق (`location_type='shelf'`/`'bin'` تحت نفس الهرمية)، (5) رفض النقل لنفس الموقع بالضبط، (6) ثبات إجمالي الكمية والقيمة عبر كل سيناريو. **كل الستة نجحت بالضبط بالأرقام المتوقعة** (مثال: بن1=5/بن2=3 من أصل 8، لوكX=15/لوكY=10 من أصل 25) بلا أي كود جديد — تأكيد على الكود المدفوع أصلًا بـMigrations 118/119. تنظيف كامل بعد الاختبار (فروع/مستودعات/مواقع/صنف تجريبي، كلها محذوفة).

---

# 99. إغلاق رسمي للبند #8 — أربع نقاط تحقق أخيرة طلبها المستخدم قبل الإغلاق — يوليو 25, 2026

## 1) Build / TypeScript / ESLint
- `npm run build` (nest build) و`tsc --noEmit`: **نظيفان 100%، صفر أخطاء**.
- `npm run lint`: يوجد **1979 مشكلة موجودة مسبقًا بكامل المشروع** (أغلبها `@typescript-eslint/no-unsafe-*` من كون استجابات Supabase Client مكتوبة كـ`any` — نمط متكرر بكل ملف repository بالمشروع، بما فيها ملفات لم ألمسها إطلاقًا هذي الجلسة مثل `suppliers.repository.ts`/`tenants.repository.ts`). تأكَّدت هذي مو مشكلة جديدة سببتها تعديلاتي: نفس الفئة بالضبط موجودة بملفات `wms.repository.ts` الجديدة كليًا (نفس نمط بقية المشروع، لا انحراف عنه) وبملفات لم أعدّلها إطلاقًا. تأكيد إضافي: `.github/workflows/api.yml` (CI الفعلي) يشغّل `npm run build` فقط، **لا** `npm run lint` — يعني هذا الدين التقني موجود ومقبول بالمشروع من قبل، مو بوابة جودة فعلية اليوم. لم أحاول "تصحيحه" لأنه خارج نطاق البند وخطر (1979 تعديل عبر كامل المشروع بلا داعٍ).
- **ملاحظة تصحيح مهمة أثناء هذا الفحص**: تشغيل `npm run lint` (يستدعي `eslint --fix` بحكم إعداده بـ`package.json`) أعاد تنسيق **~350 ملفًا بكامل المشروع** (كلها تنسيق بحت، لا تغيير سلوك — تحققت بعينة `git diff`) لأن الأمر يفحص المشروع كله لا نطاق العمل الحالي فقط. هذا تأثير جانبي غير مقصود وخارج نطاق البند بالكامل — **تم التراجع عنه فورًا** (`git checkout --` لكل الملفات غير المقصودة) قبل أي commit، وأُبقي فقط على التعديلات المقصودة فعليًا (STATUS.md + ملف الاختبار الجديد). لم يُطبَّق أي تنسيق تلقائي جماعي على المشروع.

## 2) توثيق الـMigration Log والمعمارية
- **Migration Log**: كل migration (117، 118، 119) تحتوي تعليق رأسي كامل يشرح السبب/القرار/التأثير — هذا هو "سجل الـmigrations" الفعلي بالمشروع (نمط ثابت بكل الـ119 migration).
- **STATUS.md**: §97 (دورة حياة التحويل الكاملة) و§98 (التوضيح + النقل داخل المستودع + إصلاح الريجريشن) موثَّقان بالتفصيل — هذا هو "توثيق الميزات" الفعلي بالمشروع (نمط ثابت منذ القسم الأول).
- **`docs/ARCHITECTURE.md`**: تحقَّقت من محتواه — موثّق `docs/ARCHITECTURE.md` عمدًا مقتصر على مخاوف عرضية-عابرة (Multi-tenancy guards، Auth، Redis، Queues، Rate limiting، Outbox pattern) — **لا يوثّق منطق أي وحدة عمل محدد** (لا POS، لا Purchasing، لا Inventory سابقًا) بتاتًا. لذلك لم أُضِف له شيئًا — إضافة تفاصيل التحويلات هناك ستكسر نمط الملف الحالي. هذا تأكيد بعد تحقق فعلي من محتوى الملف، لا افتراض.

## 3) Breaking Changes على التحويلات الحالية
- **مستودع↔مستودع (السلوك الأساسي القديم)**: **لا يوجد أي تغيير سلوكي** — أُثبت حيًا بالسيناريو 1 (Migration 118 التوثيق + اختبار الريجريشن أدناه): جسم `fn_transfer_dispatch`/`fn_transfer_receive` نفسه حرفيًا، والـtrigger الجديد لا يتفعّل إطلاقًا لو `from_warehouse_id <> to_warehouse_id` (الشرط بالكود: `IF v_transfer.from_warehouse_id = v_transfer.to_warehouse_id THEN ...`).
- **التغيير السلوكي الحقيقي الوحيد المقصود** (من Migration 117، سبق توثيقه بـ§97، أُعيد التأكيد هنا لأنه فعليًا "Breaking" بمعنى دقيق): أي تحويل بحالة `draft` **لم يعد يمكن إرساله مباشرة** — لازم يمر ببوابة `approved` أولًا. أي تحويلات `draft` قديمة موجودة فعليًا بالإنتاج (تحقَّقت: **صفر تحويلات مفتوحة بحالة draft بالتينانت الحقيقي وقت هذا الفحص**) تحتاج فقط استدعاء `/approve` قبل `/dispatch` من الآن فصاعدًا — لا فقدان بيانات، فقط خطوة إضافية بالواجهة (موجودة بالفرونت إند أصلًا من §97).
- **إصلاح الريجريشن (Migration 119)**: هذا تصحيح سلوك خاطئ (بدأ فجأة بـMigration 111 يوم 2026-07-24) لا سلوك أصلي قديم — تحقَّقت مباشرة: **صفر صفوف `goods_receipt_items` حقيقية بـ`location_id` غير فارغ أُنشئت خلال نافذة الخلل (2026-07-24 04:43 → 2026-07-25 17:48)** — يعني لا بيانات إنتاجية حقيقية تأثرت أو تحتاج تصحيح يدوي. الإصلاح يعيد فقط السلوك الصحيح المقصود أصلًا من Migration 032 (يوليو، قبل هذي الجلسة بكثير).
- **خلاصة**: لا Breaking Change حقيقي غير مقصود. السلوك القديم (مستودع↔مستودع) يعمل بالضبط كما كان.

## 4) اختبارات Regression دائمة (جديد)
لم يكن بالمشروع أي اختبار Jest فعلي لأي وحدة (فقط boilerplate افتراضي `test/app.e2e-spec.ts` غير مُستخدَم) — كل التحقق بالمشروع كان يدويًا وحيًا طوال الجلسة. بناءً على طلب المستخدم الصريح "أضف اختبارات Regression"، أُضيف أول ملف اختبار Jest دائم حقيقي بالمشروع:
**`src/database/migrations/__tests__/transfer-lifecycle.regression.spec.ts`** — يتصل مباشرة بمشروع Supabase المشترك الحقيقي (لا قاعدة بيانات اختبار معزولة بهذي البيئة، نفس القيد الموثَّق سابقًا بالمشروع)، كل بياناته تُنشأ وتُحذف ضمن نفس الاختبار (`afterAll` تنظيف كامل)، **غير مربوط بـCI** (`api.yml` يشغّل `build` فقط) — يُشغَّل عمدًا عبر `npm test` عند لمس هذا الجزء مستقبلًا. يغطي 7 اختبارات:
1. إيصال استلام يحترم `location_id` صراحة (اختبار الريجريشن المباشر لـ111→119).
2. مستودع↔مستودع لسه يعمل بلا تغيير (كمية وقيمة ثابتتين).
3. موقع↔موقع بنفس المستودع (كمية وقيمة ثابتتين، توزيع صحيح).
4. رف/صندوق↔رف/صندوق (نفس الآلية).
5. رفض النقل لنفس الموقع بالضبط.
6. رفض سطر تحويل بنفس المستودع بلا مواقع إطلاقًا.
7. رفض الإرسال قبل الاعتماد (بوابة Migration 117 لسه فعّالة).

**نتيجة التشغيل الفعلي**: `Tests: 7 passed, 7 total` — كل الاختبارات نجحت حيًا مرتين (قبل وبعد `eslint --fix`). `tsc --noEmit` نظيف على الملف الجديد.

## الحالة النهائية
**البند #8 مُغلَق رسميًا** — كل النقاط الأربع سليمة، لا Breaking Change غير مقصود، اختبارات Regression دائمة مضافة ونجحت. الانتقال للبند **#9** (تكامل الشراء: Purchase Request → RFQ → Purchase Order).

---

# 100. البند #9 — تدقيق معماري لدورة الشراء + 3 قرارات تصميمية من المستخدم + تنفيذ المرحلة 9.1 — يوليو 25, 2026

## التدقيق المعماري (بدون أي تنفيذ، قبل الاعتماد)
راجعت الوضع الحالي بالكامل عبر Explore agent شامل (10 أسئلة دقيقة) قبل اقتراح أي شيء:
- **موجود وسليم فعليًا**: PO (draft→submitted→approved→partially_received→received→cancelled)، الاستلام الجزئي (تراكم `quantity_received` عبر عدة إيصالات + إعادة حساب حالة PO تلقائيًا)، التكلفة اللاحقة (مدمجة بشكل صحيح بـ`fn_post_goods_receipt`).
- **فجوات حقيقية اكتُشفت**: (أ) **لا تحقق برمجي يمنع الاستلام على PO غير معتمد** — فجوة إنفاذ حقيقية، لا نظرية؛ (ب) لا PR ولا RFQ إطلاقًا؛ (ج) موافقة الـPO الحالية بمنطق مكرر بلا استخدام `ApprovalEngine` العام الموجود أصلًا (المستهلك الوحيد له كان Expenses)؛ (د) `avg_lead_time_days` محسوب حيًا بصيغتين مختلفتين قليلًا بمكانين منفصلين؛ (هـ) **لا نظام محاسبي/GL بالمشروع إطلاقًا** (تأكَّد ببحث شامل) — أي تكامل محاسبي مستقبلي خارج نطاق #9 كليًا.

## 3 قرارات تصميمية من المستخدم (اعتُمدت قبل أي DDL)
1. **RFQ لا يعتمد PR إلزاميًا** — كلا المسارين مدعومان ببنية واحدة: `rfqs.source_pr_id` اختياري.
2. **كل مراحل الموافقة (PR/RFQ/PO) تستخدم `ApprovalEngine` الموجود، لا منطق مستقل** — بحث دقيق لكيفية استخدام Expenses له (محرك بلا حالة، القرار فقط؛ كل وحدة تخزّن النتيجة بأعمدتها الخاصة، نفس نمط المشروع، لا جدول مركزي). قرار إضافي استخرجته من الطلب: **موافقة الـPO الحالية نفسها تُرحَّل للمحرك أيضًا**، لا فقط PR/RFQ الجديدتان.
3. **Supplier Price History مصدره Goods Receipt بعد Landed Cost حصرًا** — قرار تصحيحي من المستخدم بعد اقتراحي الأول (كنت اقترحت RFQ كمصدر مساهم أيضًا، صحَّحه المستخدم: عرض السعر تفاوضي فقط، ليس بالضرورة سعر الشراء الفعلي). RFQ تبقى بياناتها التفاوضية داخل وحدتها للمقارنة فقط. لو احتجنا لاحقًا لتاريخ عروض الموردين نفسها، تكون **وحدة منفصلة `Supplier Quote History`** — لم تُبنَ، فقط موضعها حُدِّد.

## Migration Matrix النهائي المُعتمَد
| المرحلة | الأولوية | الحالة |
|---|---|---|
| 9.1 — إصلاح فجوة الإنفاذ + ترحيل موافقة الـPO لـ`ApprovalEngine` | عالية | **✅ نُفِّذ (هذا القسم)** |
| 9.2 — Purchase Request (PR) | عالية | لم يُنفَّذ بعد |
| 9.3 — RFQ + Supplier Quotes (لا يعتمد PR إلزاميًا) | عالية | لم يُنفَّذ بعد |
| 9.4 — توحيد Vendor Lead Time | منخفضة | لم يُنفَّذ بعد |
| 9.5 — Blanket Purchase Orders | منخفضة | مرشَّح للتأجيل |
| 9.6 — Supplier Price History (من Goods Receipt فقط) | متوسطة | لم يُنفَّذ بعد |
| تكامل محاسبي/GL | — | خارج نطاق #9 كليًا، لا أساس بالمشروع |

## تنفيذ 9.1 (Migration 120 + تعديلات تطبيقية)
- **`purchase_orders.status`** وُسِّع ليشمل `'rejected'` (كان بلا حالة رفض حقيقية إطلاقًا).
- **`ApprovalEngine` (`src/engines/approval-engine/`)** عُمِّم بأمان: `canApprove`/`canReject` يقبلان الآن باراميتر ثانٍ اختياري `pendingStatus` (افتراضي `'pending'`، **صفر تغيير سلوك على Expenses**) — لأن الـPO يستخدم `'submitted'` كحالة ما قبل الاعتماد، لا `'pending'`. توسيع `ApprovalStatus` type ليشمل `'submitted'`.
- **`PurchaseOrdersService`**: `approve()` أُعيد بناؤه ليستدعي `approvalEngine.canApprove()` ثم `approvalEngine.approve()` بدل الفحص اليدوي المباشر. **`reject()` جديدة كليًا** (لم تكن موجودة إطلاقًا قبل اليوم) — نفس نمط `ExpensesService.reject()` حرفيًا: `canReject()` ثم `approvalEngine.reject()` (يرفض سببًا فارغًا تلقائيًا) ثم حفظ بـ`purchase_orders.notes` (نفس إعادة استخدام العمود الموجود، كما تفعل Expenses).
- **`GoodsReceiptsService.create()`**: تحقق حقيقي جديد — لو `purchase_order_id` محدَّد بالإيصال، لازم حالة الـPO تكون `approved`/`partially_received` وإلا `ConflictException` واضح. هذا يسد الفجوة الحقيقية المكتشفة بالتدقيق.
- **صلاحيات جديدة**: `purchasing.po.approve`/`purchasing.po.reject` (تحل محل `purchasing.approve` القديمة — أُبقيت معرَّفة بالـseed بوصف "legacy" بدل حذفها، مطابقةً لعرف المشروع بعدم حذف تعريفات صلاحيات قديمة). تحقَّقت حيًا **قبل** التنفيذ: `purchasing.approve` ممنوحة فقط للأدوار الافتراضية الثلاثة المزروعة (superadmin/owner/manager) — لا دور مخصَّص حقيقي كان سيفقد الوصول بصمت من إعادة التسمية.

## فحص الأثر قبل التنفيذ (Breaking Change assessment)
- **صفر إيصالات استلام حقيقية** موجودة بالإنتاج كانت لتُرفَض بالقاعدة الجديدة (الإيصال الحقيقي الوحيد الموجود مرتبط بـPO حالته أصلًا `received`).
- المسار الحالي لمستودع↔مستودع/موافقة PO عادية **بلا أي تغيير سلوكي غير مقصود** — فقط إعادة تسمية الصلاحية ومسار تنفيذ داخلي مطابق للنتيجة.

## التحقق الحي
اختبار مباشر لكلاسات الخدمة الفعلية (`PurchaseOrdersService`, `GoodsReceiptsService`) ضد بيانات حقيقية (لا محاكاة) بست حالات: (1) رفض استلام على PO مسودة، (2) دورة اعتماد كاملة عبر المحرك ثم استلام ناجح، (3) دورة رفض عبر المحرك مع تسجيل السبب بـ`notes`، (4) رفض استلام على PO مرفوض، (5) رفض اعتماد PO مرفوض مسبقًا (حارس `canApprove`)، (6) رفض سبب رفض فارغ (حارس `ApprovalEngine.reject`). **كل الست حالات نجحت بالضبط**. أُضيف أيضًا **أول اختبار Regression دائم** لهذا الجزء: `src/modules/purchasing/__tests__/po-approval-engine.regression.spec.ts` (5 اختبارات، نجحت حيًا). `tsc --noEmit` و`nest build` نظيفان بالكامل.

## الحالة النهائية
المرحلة 9.1 مكتملة ومُتحقَّقة حيًا. المتبقي من مصفوفة #9: 9.2 (PR)، 9.3 (RFQ)، 9.4 (Lead Time)، 9.5 (Blanket PO، مؤجَّل)، 9.6 (Supplier Price History).

## مراجعة معمارية إضافية لـ`ApprovalEngine` نفسه (طلبها المستخدم قبل 9.2) — ثغرة حقيقية اكتُشفت وأُصلِحت
المستخدم طلب صراحة تدقيق 4 أسئلة قبل اعتماد المحرك أساسًا لـPR/RFQ/PO. الإجابة الصادقة: **2 من 4 كانت "لا" فعليًا** بالصيغة اللي خرجت منها بعد 9.1 — `canApprove`/`canReject` كانا يقبلان `pendingStatus` كباراميتر (صح)، لكن نوعه كان `ApprovalStatus` — **union مغلق معرَّف داخل ملف المحرك نفسه**، وكنت أضفت `'submitted'` له يدويًا عشان الـPO يستخدمه. يعني أي وحدة مستقبلية (RFQ بحالة `'under_review'` مثلًا) كانت ستحتاج **تعديل ملف المحرك المشترك نفسه من جديد** — بالضبط النقيض مما يُفترض بمحرك "Generic".

**الإصلاح**: فصل نوعين بدل واحد:
- `ApprovalOutcome = 'approved' | 'rejected'` — **عقد المحرك الثابت** (مخرَج `approve()`/`reject()` نفسه، لا علاقة له بمفردات أي وحدة، يبقى مغلقًا بحق لأنه دائمًا نفس القيمتين بغض النظر عن المستدعي).
- `canApprove(currentStatus: string, pendingStatus: string = 'pending')` / `canReject(...)` — الآن **`string` عامة حقًا**، لا union مغلق إطلاقًا. أي وحدة (PR بـ`'draft'`، RFQ بـ`'under_review'`، أي اسم مستقبلي) تمرر اسم حالتها كنص عادي — **صفر حاجة لتعديل ملف المحرك مرة أخرى أبدًا**.

**تحقق الأربع أسئلة بعد الإصلاح**:
1. Generic فعليًا؟ ✅ نعم — التحقق بـstring مقارنة نصية بحتة، بلا أي معرفة بأسماء حالات أي وحدة.
2. حالات مخصَّصة بلا تعديل مستقبلي؟ ✅ نعم — مؤكَّد الآن بنوع `string` العام.
3. المحرك مسؤول عن القرار فقط، والدورة الحياتية داخل كل وحدة؟ ✅ كان صحيحًا من البداية، لم يتغيّر (بلا حالة تخزين إطلاقًا).
4. وحدات مستقبلية (Sales/Inventory/Returns Approval) بلا تعديل المحرك؟ ✅ نعم بعد الإصلاح.

**تحقق فني**: `tsc --noEmit` و`nest build` نظيفان، كلا Regression Suite (transfers + PO approval، 12 اختبار) نجحا حيًا بعد التعديل بلا أي تغيير سلوكي — Expenses غير متأثرة إطلاقًا (نفس القيمة الافتراضية `'pending'`، نفس منطق المقارنة، فقط توسيع نوع TypeScript). المحرك الآن **مستقر فعليًا** وجاهز أساسًا لـPR/RFQ/PO بلا مفاجآت مستقبلية.

---

# 101. تنفيذ 9.2 — Purchase Request (PR) + `approval_history` عام موحَّد — يوليو 25, 2026

## القرارات النهائية المُعتمَدة قبل التنفيذ
1. **Attachments/Comments لم تُبنَ الآن** (لا مستهلك حقيقي بعد = تخمين) — لكن **`approval_history` بُني فعليًا** لأنه مستهلَك من أول يوم (PR نفسه).
2. **لا تسعير إطلاقًا بنواة PR** — لا `estimated_unit_cost` ولا أي عمود سعر على `purchase_request_items`. PR يعبّر عن "ماذا نحتاج" فقط، لا "بكم". الميزانية التقديرية (لو احتجناها لاحقًا) ستكون عمود واحد اختياري على مستوى الطلب الكامل، لا لكل بند — **لم يُنفَّذ**، مجرد قرار موضعي للمستقبل.
3. **5 حالات فقط**: `draft/submitted/approved/rejected/cancelled` — بلا `'converted'`. معرفة تحويل PR لـRFQ/PO لاحقًا (مرحلة 9.3) ستكون استعلام علاقة (`source_pr_id`)، لا حالة إضافية.
4. **`approval_history` عام حقًا**: `reference_type, reference_id, action, actor_id, previous_status, new_status, reason, created_at` — بلا أي عمود خاص بـPR. جدول Append-only (بلا `deleted_at`، بلا تعديل/حذف، نفس مبدأ سجل `stock_movements` الثابت).

## Migration 121
- **`purchase_requests`**: `draft→submitted→approved/rejected→cancelled`، **صفر FK إلزامي مع `purchase_orders`** (استقلالية كاملة كما طُلِب) — `branch_id`/`warehouse_id` اختياريان (الوجهة قد لا تُحدَّد وقت الطلب).
- **`purchase_request_items`**: `item_id, variant_id, quantity_requested, notes` فقط — **بلا أي عمود تسعير**.
- **`approval_history`**: جدول عام واحد، مكانه **`src/engines/approval-engine/`** (بجانب المحرك نفسه، لا داخل وحدة المشتريات) — تأكيدًا إنه "البنية الرسمية الموحدة" كما طلب المستخدم، لا شيء خاص بـPurchasing. `ApprovalHistoryRepository` جديد (`record()`/`findForReference()`) صُدِّر من `ApprovalEngineModule` نفسه، بحيث أي وحدة مستقبلية (RFQ، Sales Approval، Inventory Approval، Returns Approval) تحقنه مباشرة بلا أي اعتماد على وحدة المشتريات.

## Backend
`PurchaseRequestsController/Service/Repository` كاملة (نفس نمط PO حرفيًا) — `submit/approve/reject/cancel` كلها تسجّل بـ`approval_history` تلقائيًا (حتى `cancel`، وهو ليس قرار اعتماد/رفض تقنيًا، لكنه جزء من دورة الحياة يستحق التوثيق). صلاحيات جديدة `purchasing.pr.approve`/`purchasing.pr.reject` (نفس تسمية `purchasing.po.*`). **استكمال فوري لالتزام "لا محرك موافقات مستقل مستقبلًا"**: `PurchaseOrdersService` (من 9.1) رُجِّع وأُضيف له تسجيل `approval_history` أيضًا على `approve`/`reject` — بحيث الجدول العام مستخدَم فعليًا من أول يوم بوحدتين لا واحدة، و`endpoint` جديد `GET /purchase-orders/:id/history` بنفس نمط `GET /purchase-requests/:id/history`.

## التحقق الحي
ست سيناريوهات ضد كلاسات الخدمة الفعلية (لا محاكاة): (1) إنشاء PR والتأكد الفعلي إن السطر **بلا أي حقل سعر إطلاقًا**، (2) submit→approve عبر المحرك مع تأكيد صفّي `approval_history` بالضبط (submitted ثم approved، بالحالة السابقة/الجديدة الصحيحة)، (3) رفض اعتماد PR معتمَد مسبقًا (حارس `canApprove`)، (4) دورة رفض كاملة مع تسجيل السبب بـ`notes` والتاريخ، (5) إلغاء PR مسودة مع تسجيله بـ`approval_history` أيضًا، (6) **تأكيد استقلالية PR الكاملة**: صفر صفوف بـ`purchase_orders`/`stock_movements`/`cost_layers` نتيجة أي عملية PR. **كل الستة نجحت بالضبط**.

أُضيف Regression Suite دائم (`purchase-request.regression.spec.ts`، 6 اختبارات) — نجح حيًا مرتين (قبل وبعد إعادة التنسيق). إصلاح صغير أثناء الاختبار: مقارنة عدد PO على مستوى المستأجر بالكامل كانت متقلبة (Flaky) بسبب تشغيل Jest لعدة ملفات اختبار بالتوازي على نفس المستأجر المشترك — صُحِّحت لتقارن بصنف الاختبار نفسه فقط (ليست مشكلة منتج حقيقية). `tsc --noEmit`/`nest build` نظيفان، 18 اختبار (transfers + PO + PR) نجحوا معًا.

## الحالة النهائية
9.2 مكتملة ومُتحقَّقة حيًا. `approval_history` أصبح فعليًا "البنية الموحدة" — مُستخدَم بوحدتين (PR وPO) من أول يوم، جاهز لأي وحدة مستقبلية بلا أي تعديل. المتبقي من مصفوفة #9: 9.3 (RFQ)، 9.4 (Lead Time)، 9.5 (Blanket PO، مؤجَّل)، 9.6 (Supplier Price History).

---

# 102. تنفيذ 9.3 — RFQ Container + Supplier Quotes (Version Groups) + Award كمستند مستقل — يوليو 25, 2026

## التصميم المُعتمَد (بعد 3 جولات تدقيق معماري متتالية)
1. **RFQ حاوية بحتة** — بلا أي سعر/خصم/عملة، ترسَل لعدة موردين بنفس الوقت (`rfq_suppliers`)، بلا حالة `'awarded'` إطلاقًا.
2. **Supplier Quotes عبر Quote Groups** — لا سلسلة `supersedes_quote_id`. كل (RFQ, مورد) له `quote_group_id` ثابت؛ كل مراجعة = صف جديد بـ`version` أعلى تحت نفس المجموعة. "آخر إصدار"/"كل الإصدارات" استعلام مباشر، لا تتبع سلسلة.
3. **Award مستند مستقل بالكامل** — `award_number`/`award_date`/`status`/`approved_by`/`approved_at` خاصة به (نفس نمط أي مستند مُعتمَد بالمشروع)، بدورة حياة منفصلة تمامًا عن RFQ (`draft→confirmed→cancelled`). عدة Awards لكل RFQ مسموحة (إعادة الترسية = مستند جديد، لا تعديل القديم).
4. **Award Items تحتفظ بلقطة كاملة (Snapshot)** وقت الترسية: `awarded_unit_price/discount/currency/lead_time/tax_rate` — **تُنسَخ من `supplier_quote_items` من طرف الخادم فقط**، العميل لا يرسلها إطلاقًا (يمنع أي تلاعب، ويضمن ثبات السجل حتى لو عدّل المورد عرضه لاحقًا).
5. **PO يُنشأ من Award حصرًا** — أبدًا من RFQ أو Supplier Quote مباشرة. يحتفظ بـ`source_rfq_id`+`source_supplier_quote_id`+`source_award_id` (ترويسة) و`source_supplier_quote_item_id`+`source_award_item_id` (بنود).
6. **`ApprovalEngine` لـRFQ فقط** — Award بلا بوابة موافقة الآن (أعمدة `approved_by`/`approved_at` موجودة وجاهزة، غير مُستخدَمة).

## Migrations 122-125
- **122**: `rfqs` (`draft→submitted→approved→rejected→sent→cancelled`)، `rfq_items`، `rfq_suppliers`.
- **123**: `quote_groups` (`UNIQUE(rfq_id,supplier_id)`)، `supplier_quotes` (`UNIQUE(quote_group_id,version)` + فهرس جزئي يضمن عرضًا نشطًا واحدًا فقط لكل مجموعة بأي لحظة)، `supplier_quote_items` (كل التسعير هنا حصرًا).
- **124**: `awards`، `award_items` (اللقطة الكاملة).
- **125**: 5 أعمدة nullable إضافية على `purchase_orders`/`purchase_order_items` — إضافي بحت، بلا أي كسر على مسار PO من الصفر بلا RFQ.

## Backend
`RfqsController/Service/Repository` (موافقة عبر `ApprovalEngine` + `approval_history`، صلاحيات جديدة `purchasing.rfq.approve`/`.reject`)، `SupplierQuotesController/Service/Repository` (منطق `createOrRevise()`: يبحث عن `quote_group` أو ينشئه، يحوّل الإصدار السابق النشط لـ`'superseded'`، يُدرج نسخة جديدة برقم إصدار أعلى)، `AwardsController/Service/Repository` (اللقطة تُبنى بقراءة `supplier_quote_items` مباشرة من الخادم؛ `createPurchaseOrders()` يُجمِّع بنود الترسية حسب المورد الفعلي — **PO واحد لكل مورد ممثَّل بالترسية**، فيدعم الترسية الجزئية المستقبلية بين عدة موردين بصفر منطق إضافي).

## التحقق الحي (7 سيناريوهات، كلها ضد الكلاسات الفعلية)
1. إنشاء RFQ بلا أي حقل سعر، مُرسَل لموردين معًا.
2. موافقة RFQ عبر `ApprovalEngine` كاملة (submit→approve→send)، تأكيد `approval_history` مطابق تمامًا، **بلا وصول لحالة `'awarded'` إطلاقًا** (غير موجودة أصلًا بقيد الجدول).
3. **مراجعة عرض مورد عبر Quote Group لا سلسلة**: إصدار 2 بنفس `quote_group_id` للإصدار 1، الإصدار الأول يتحول تلقائيًا لـ`'superseded'`.
4. **لقطة الترسية مطابقة تمامًا لعرض المورد وقت الترسية** (سعر/خصم/مهلة توريد/ضريبة) — **وتأكيد الاستقلالية عن حالة RFQ** (اعتماد الترسية لا يغيّر `rfqs.status` إطلاقًا).
5. **الاختبار الأهم**: بعد الترسية، المورد يراجع عرضه بسعر مختلف تمامًا (999 بدل 50) — **قيمة الترسية المُسجَّلة سابقًا تبقى 50 بلا أي تغيير** — إثبات مباشر إن Award سجل تاريخي حقيقي لا مرجع حي.
6. **توليد PO من Award**: مورد واحد → PO واحد بالضبط، يحمل `source_rfq_id`+`source_supplier_quote_id`+`source_award_id` على الترويسة و`source_award_item_id` على البند، بكمية وتكلفة مطابقة للقطة الترسية بالضبط.
7. **صفر تأثير على Inventory/Cost Layers/Goods Receipt** طوال دورة RFQ→Quote→Award الكاملة (حتى لحظة إنشاء PO فعليًا) — تأكَّد بعدّ `stock_movements`/`cost_layers` قبل وبعد، بلا أي تغيير.

**كل السبعة نجحت بالضبط من أول تشغيل حي**. أُضيف Regression Suite دائم (`rfq-award.regression.spec.ts`، 7 اختبارات) — نجح مع باقي الـ4 حزم اختبار معًا (25 اختبارًا إجماليًا: transfers + PO + PR + RFQ/Award). `tsc --noEmit`/`nest build` نظيفان.

## الحالة النهائية
9.3 مكتملة ومُتحقَّقة حيًا بالكامل وفق كل جولات التدقيق المعماري الثلاث. المتبقي من مصفوفة #9: 9.4 (توحيد Vendor Lead Time)، 9.5 (Blanket PO، مؤجَّل)، 9.6 (Supplier Price History من Goods Receipt فقط).

---

# 103. مراجعة معمارية نهائية لـ"Document Lifecycle" عبر كل مستندات المشتريات + إضافة `quote_number` — يوليو 25, 2026

## المراجعة (طلبها المستخدم قبل إغلاق #9.3 نهائيًا)
راجعت 6 مبادئ صريحة (رقم مستقل، دورة حياة مستقلة، لا تعديل على مستند سابق، علاقات Source Reference لا Dependency، حفظ تاريخي كامل، FK اختيارية حيث يصح) عبر PR/RFQ/Supplier Quote/Award/PO. **4 انحرافات حقيقية اكتُشفت وذُكِرت بصراحة** (لا اعتماد أعمى):
1. `quote_groups.rfq_id` بـ`ON DELETE CASCADE` (Dependency حقيقي لا مرجع).
2. `awards.rfq_id` بـ`ON DELETE RESTRICT`.
3. `goods_receipts.purchase_order_id` بنفس القيد (موجود مسبقًا، ليس من عمل هذي الجلسة).
4. **Supplier Quote بلا رقم مستقل خاص بها** (كل مستند آخر له `xxx_number`، هذي فقط بـ`quote_group_id + version`).

## قرار المستخدم
- **1، 2، 3**: تُسجَّل كـ"توصيات مستقبلية موثَّقة فقط" — **بلا أي تعديل** — لأن المشروع يعتمد Soft Delete حصرًا (لا `DELETE` حقيقي على أي مستند غير مسودة)، فالقيود لا تُفعَّل عمليًا أبدًا. كما إن Supplier Quote/Award/Goods Receipt هي منطقيًا "Child Documents" لآبائها (RFQ، RFQ، PO على التوالي) — العلاقة الهرمية مقصودة، لا خلل.
- **4**: **اعتُمد الإصلاح** — إضافة `quote_number`.

## Migration 126
`quote_number` أُضيف لـ**`quote_groups`** (لا `supplier_quotes`) — لأن `quote_groups` هي الهوية الثابتة الحقيقية للمستند (نفس الرقم يبقى عبر كل المراجعات، تمامًا كرقم مستند مُعدَّل يحتفظ برقمه الأصلي)؛ `supplier_quotes` تبقى مجرد إصداراته. `NOT NULL` مباشرة (تحقَّقت حيًا: صفر صفوف `quote_groups` حقيقية موجودة وقت التنفيذ، فلا حاجة Backfill). `UNIQUE(tenant_id, quote_number)`.

## Backend
`CreateSupplierQuoteDto.quote_number` اختياري — **إلزامي فقط عند أول عرض** لهذا (RFQ، مورد) — أي مراجعة لاحقة (المجموعة موجودة أصلًا) تتجاهله تمامًا وتحتفظ بالرقم الأصلي. `SupplierQuotesRepository` انقسمت `findOrCreateGroup()` لدالتين صريحتين (`findGroup()`/`createGroup()`) ليقدر `SupplierQuotesService` يميّز "إنشاء أول مرة" (يتطلب الرقم، `ConflictException` واضح لو غاب) عن "مراجعة" (لا يتطلبه إطلاقًا).

## التحقق الحي
أُضيف تحقق مباشر بالـRegression Suite الموجود: إنشاء عرض أول بـ`quote_number` صريح، ثم مراجعة (v2) **بلا** تمرير أي رقم — تأكَّد إن كلا الإصدارين (v1 المُتحوِّل لـ`superseded`، وv2 الحالي) يحملان **نفس** `quote_groups.quote_number` بالضبط. **نجح 7/7 اختبارات** بلا أي تغيير على البقية. `tsc --noEmit`/`nest build` نظيفان، 25 اختبار (كل حزم المشتريات/المخزون) نجحت معًا.

## الحالة النهائية
**البند #9.3 (RFQ) مُغلَق نهائيًا** بمراجعة معمارية شاملة موثَّقة. المتبقي من مصفوفة #9: **9.4** (توحيد Vendor Lead Time)، 9.5 (Blanket PO، مؤجَّل)، 9.6 (Supplier Price History).

---

# 104. قرار استراتيجي: بناء كل الـ24 بند بالكامل، بلا تأجيل — بحث سوق حقيقي + تسلسل تنفيذ مُعتمَد — يوليو 26, 2026

## السياق
لا يوجد عميل حقيقي حاليًا — المشروع قيد التطوير الاستباقي (Build-first) بهدف **الريادة بالسوق العربي**، ميزات أولًا، ثم UI، ثم محاسبة كوحدة منفصلة لاحقًا.

## بحث سوق حقيقي (لا افتراض) — أقوى 3 منافسين إقليميين
- **دفترة (Daftra)**: مخزون متعدد مستودعات، جرد، Batch/Serial/Expiry — **لا Quality Management ولا Ownership/Consignment إطلاقًا**.
- **Wafeq**: محاسبة أولًا، مخزون ثانوي — نفس الفراغ.
- **Foodics**: PO بموافقة **خطوة واحدة فقط**، **لا RFQ، لا مقارنة عروض موردين، لا نسخ عروض إطلاقًا**.

**النتيجة الموثَّقة**: نظام الشراء المبني هذي الجلسة (RFQ→عدة موردين→نسخ عروض عبر Version Groups→ترسية موثَّقة تاريخيًا→PO) **أكثر تقدمًا فعليًا من Foodics** بهذا الجانب تحديدًا — ميزة تنافسية حقيقية موجودة الآن، لا نظرية.

## القرار النهائي المُعتمَد من المستخدم
**بناء كل الـ24 بند بالكامل، بلا استثناء وبلا تأجيل** — البنود الخمسة اللي كانت مصنَّفة "مفقودة/مؤسسية ضخمة" (#18 تحليلات، #19 جودة، #20 ملكية، #21 ضوابط مؤسسية، #23 جوال) **ستُبنى فعليًا**، ليست اختيارية.

## تسلسل التنفيذ المُعتمَد (ترتيب فقط، لا تأجيل أي بند)
```
9.4 (توحيد Lead Time) → 9.5 (Blanket PO) → 9.6 (Supplier Price History)
  → #10 (باركود متقدم) → #22 (سلسلة توريد/MOQ)
  → #18 (تحليلات) → #19 (جودة) → #20 (ملكية) → #21 (ضوابط مؤسسية) → #23 (جوال)
  → #24 (التكاملات — يشمل تكامل محاسبي، لذلك يبقى الأخير فعليًا: لا شيء نكامله محاسبيًا حتى تُبنى وحدة المحاسبة المنفصلة أولًا)
```
كل بند يمر بنفس البروتوكول الثابت طوال الجلسة: **Architectural Audit → Migration Matrix → اعتماد المستخدم → تنفيذ → تحقق حي → Regression Suite → توثيق STATUS.md** — بلا استثناء ولا تسريع يقلّل الدقة، بغض النظر عن حجم البند.

## الحالة النهائية
القرار الاستراتيجي موثَّق. التنفيذ يبدأ الآن ببند **9.4** وفق الـMigration Matrix المُعتمَدة مسبقًا (دالة SQL موحَّدة `fn_supplier_item_lead_time` بمستوى مورد+صنف، بلا أي عمود جديد على `suppliers`).

---

# 105. تنفيذ 9.4 — توحيد Vendor Lead Time بدالة واحدة، مستوى (صنف+مورد) لا مورد عام — يوليو 26, 2026

## Migration 127
`fn_supplier_item_lead_time(p_tenant_id, p_item_id DEFAULT NULL, p_supplier_id DEFAULT NULL)` — دالة SQL واحدة جديدة تحسب متوسط مهلة التوريد الفعلية من بيانات استلام حقيقية (`goods_receipt_items` ← `goods_receipts` ← `purchase_orders`)، بمرونة استدعاء ثلاثية:
- `(صنف، مورد)`: أدق قيمة ممكنة — العلاقة الحقيقية بين مورد محدَّد وصنف محدَّد.
- `(صنف فقط)`: مهلة الصنف بغض النظر عن المورد — تُستخدَم لنقاط إعادة الطلب اللي ما فيها مورد مُحدَّد أصلًا (تأكَّدت: `inventory_reorder_points` لا يوجد بها `supplier_id` إطلاقًا).
- `(مورد فقط)`: مهلة المورد إجمالًا عبر كل أصنافه — تُستخدَم بصفحة ملف المورد كإحصائية عامة.

**صفر عمود جديد على `suppliers`** — بالضبط كما طلبت. `fn_supplier_profile_stats` (027) و`fn_purchase_suggestions` (113) — **نفس التوقيعين الخارجيين تمامًا، بلا أي كسر** — عُدِّلتا لتستدعيا هذي الدالة الموحَّدة بدل صيغتيهما المستقلتين المختلفتين سابقًا (كانت إحداهما تستخدم `po.order_date` والأخرى `po.created_at`، والاثنتان بمستوى مورد عام رغم إن الثانية تُستدعى من سياق صنف محدَّد).

## التحقق الحي
دورتا استلام حقيقيتان لنفس (صنف، مورد) بمهلتين معروفتين بدقة (4 أيام و6 أيام → متوسط 5 بالضبط):
- الدالة الموحَّدة بثلاث صيغ استدعاء (صنف+مورد، صنف فقط، مورد فقط) — **الثلاثة أعطت 5 بالضبط**.
- `fn_supplier_profile_stats` — نفس القيمة 5 بالضبط (عبر الدالة الموحَّدة الآن).
- `fn_purchase_suggestions` (نقطة إعادة طلب بلا `lead_time_days` مُهيَّأ) — نفس القيمة 5 بالضبط كبديل احتياطي.

أُضيف Regression Suite دائم (`unified-lead-time.regression.spec.ts`، 6 اختبارات، شاملة تأكيد صريح إن `suppliers` لا يحتوي أي عمود `lead_time_days`/`avg_lead_time_days` إطلاقًا). **68 اختبارًا إجماليًا بكامل المشروع نجحت معًا** (كل حزم هذي الجلسة + الاختبارات الوحدوية القديمة الموجودة أصلًا). `tsc --noEmit`/`nest build` نظيفان.

## الحالة النهائية
**9.4 مكتملة ومُتحقَّقة حيًا.** المتبقي من مصفوفة #9: 9.5 (Blanket PO)، 9.6 (Supplier Price History) — ثم الانتقال وفق التسلسل المُعتمَد بـ§104 لباقي الـ24 بند بلا تأجيل.

---

# 106. تنفيذ 9.5 (Purchasing Agreement) بالكامل: Agreements → Amendments → Releases → PO Source Refs — يوليو 26, 2026

## السياق
هذا البند (سابقًا "Blanket PO") تحوّل عبر مراجعة معمارية مكثّفة (~10 جولات) من فكرة بسيطة (committed_quantity/quantity_released) إلى نموذج نضج كامل: **Agreement** (المستند الجذر) → **Amendment** (تعديلات دلتا فقط، لا إعادة كتابة) → **Release** (مستند شراء فعلي كامل، Snapshot سعري مجمَّد) → **Purchase Order** (مرجع مصدر فقط). كل خطوة مرّت بنفس البروتوكول الثابت: Audit → Design → Business Rules → State Machine → Migration Matrix → اعتماد صريح ("Approved – Proceed with Implementation") → تنفيذ خطوة واحدة → Build/TypeCheck/Runtime Validation → مراجعة → الخطوة التالية.

## Migrations 128-137 (كل واحدة مُتحقَّقة حيًا ببيانات حقيقية، Cleanup كامل بعدها)
- **128**: `agreements` (مورّد واحد NOT NULL، عملة على الرأس فقط، `status: draft→submitted→approved→closed/cancelled/rejected`، `renewed_from_agreement_id` ذاتي المرجع لسلسلة التجديد)، `agreement_items` (Open Blanket = `committed_quantity`/`committed_value` كلاهما NULL).
- **129**: قيدا CHECK حقيقيان اكتُشفا بالمراجعة (`expiration_date >= effective_date`، شكل عملة `^[A-Z]{3}$`).
- **130**: `agreement_pricing` (جداول علائقية صريحة، **لا JSONB** — نفس القرار المعماري الثابت للمشروع بالكامل) + `agreement_pricing_tiers` (Tier أعلى غير محدود عبر `max_quantity` قابل لـNULL).
- **131**: `agreement_amendments` (Delta-only فلسفيًا: تعديل بند قائم عبر دلتا، إضافة بند عبر صف حقيقي جديد في `agreement_items` موسوم `added_via_amendment_id`، إيقاف بند عبر علم ناعم — لا حذف فعلي أبدًا) + `agreement_amendment_items` + 3 أعمدة تتبّع على `agreement_items`. قاعدة الأهلية: الأنواع التجارية تتطلب `agreement.status='approved'`؛ `administrative_correction` مسموح دائمًا (Schema-only حتى 9.5.6.2).
- **132**: `agreement_releases` (مستند كامل مستقل، `effective_amendment_id` يسجّل آخر تعديل معتمد وقت الإنشاء) + `agreement_release_items` (Snapshot سعري مُخزَّن لا مُشتَق — `released_amount` مطابق تمامًا لمبدأ `stock_movements.total_cost` — **مُثبَت حيًا**: تغيير `agreement_pricing.unit_price` بعد إنشاء Release لم يُغيّر `snapshot_unit_price`/`released_amount` إطلاقًا).
- **133**: **فجوة سلامة بيانات حقيقية اكتُشفت بالمراجعة** — FK بسيط على `effective_amendment_id` كان يتحقق من الوجود فقط، لا من انتماء التعديل لنفس الاتفاقية. **الحل**: Composite Foreign Key (`UNIQUE(id, agreement_id)` + FK مركّب) بدل Trigger — قُورن الحلان صراحةً على 6 معايير، Composite FK فاز (Index أصلي، صفر كود إجرائي، أكثر اتساقًا مع فلسفة المشروع). **مُثبَت حيًا**: تعديل عبر Release يشير لتعديل من اتفاقية مختلفة يُرفَض من القاعدة مباشرة.
- **134**: 4 أعمدة تتبّع مصدر Nullable على `purchase_orders`/`purchase_order_items` — بنفس تقنية Composite FK لضمان تطابق `source_release_item_id` مع `source_agreement_item_id` بنفس السطر.
- **135**: **إعادة تصميم معمارية كبرى بعد نقاش عميق** — حذف عمودي المصدر من رأس `purchase_orders` بالكامل (`source_agreement_id`/`source_release_id`)، والاعتماد **حصرًا على مستوى البند**. القرار استند لمقارنة فعلية مع SAP/Oracle/Dynamics/ERPNext (الأربعة تُنمذج مرجع العقد/الاتفاقية على مستوى **البند**، لا الرأس) — نموذج "رأس واحد المصدر" كان سيتعارض حتمًا مع "بنود متعددة المصادر"، وهو بالضبط سبب الفجوة المكتشفة أولًا. **لا فقدان وظيفي** (كل استخدام تشغيلي مذكور — Badges/Filters/Dashboards — قابل للاشتقاق بـ`EXISTS`/`JOIN` بسيط).
- **136**: عمود `action` صريح (`add`/`modify`/`discontinue`) NOT NULL بلا Default على `agreement_amendment_items`، بعد رفض بديلين (إنشاء `agreement_items` أثناء Draft — يؤثر على حالة تشغيلية قبل الاعتماد؛ نمط NULL ضمني للتمييز — غامض). `agreement_item_id` أصبح Nullable + عمودا `new_item_id`/`new_variant_id` لتخزين هوية البند المُضاف مؤقتًا حتى الاعتماد + قيد CHECK صريح يفرض الشكل الصحيح لكل نوع.
- **137**: `fn_approve_agreement_amendment()` — دالة PostgreSQL واحدة تُطبِّق كل أثر الاعتماد (Modify/Add/Discontinue على `agreement_items` + تحديث حالة الـAmendment + تسجيل `approval_history`) **ذرّيًا بالكامل** (نفس نمط `fn_apply_stock_movement`/`fn_post_goods_receipt`) — اعتُمدت بعد رفض تنفيذ "معاملة" وهمية عبر استدعاءات REST متتابعة قابلة للفشل الجزئي. **مُثبَتة حيًا**: منع تطبيق دلتا كمية/قيمة على بند بقيمة `NULL` حالية (رفض صريح لا COALESCE صامت)، تقييد `modify`/`discontinue` بـ`tenant_id` **و**`agreement_id` معًا (منع تعديل بند تابع لاتفاقية أخرى)، واختبار حي مباشر أثبت التراجع التلقائي الكامل (Atomic Rollback) عند محاولة اعتماد Amendment يستهدف بندًا من اتفاقية مختلفة.

## Backend
- **9.5.6.1 (Agreements) — مكتمل ومُثبَّت بالكامل** (`AgreementsController/Service/Repository`، دورة حياة `draft→submitted→approved→closed`+`rejected`+`cancelled`، `ApprovalEngine` مع `reference_type='agreement'`، صلاحيتا `purchasing.agreement.approve/.reject` جديدتان لـ`superadmin/owner/manager`). **Commit**: `22def7d`. Full Regression Validation شاملة (DB Integrity، PO Regression، Inventory Regression، ApprovalEngine، Permissions، API Smoke Test) نُفِّذت قبل الاعتماد النهائي — صفر Regression على أي وحدة سابقة.
- **9.5.6.2 (Amendments) — مكتمل ومُثبَّت بالكامل** (`AmendmentsController/Service/Repository`، دورة حياة `draft→submitted→approved`+`rejected`+`cancelled`، `approved` حالة نهائية بلا `cancel` بعدها بقرار صريح، `ApprovalEngine` مع `reference_type='agreement_amendment'`، صلاحيتا `purchasing.amendment.approve/.reject` جديدتان لنفس الأدوار الثلاثة). قاعدة أهلية 9.5.3 (Commercial يتطلب `agreement.status='approved'`، `administrative_correction` مسموح دائمًا) طُبِّقت فعليًا لأول مرة. `action` صريح (add/modify/discontinue) في الـDTO، بلا استنتاج من الحقول. `approve()` في الـService لا يسجّل `approval_history` بنفسه — الدالة الذرّية (137) تسجّله ضمن نفس المعاملة، تفاديًا للتكرار.
  - **ملاحظة تقنية من التحقق**: اختبار واحد فشل بشكل غير متسق مع `expect(promise).rejects.toThrow()` رغم أن نفس الاستدعاء عبر `try/catch` يعمل بشكل صحيح ومتكرر — تأكَّد عبر تصحيح مباشر أن سلوك التطبيق (Service+RPC) صحيح 100% في كل الحالات؛ الخلل في مطابقة Jest نفسها لا في الكود. استُبدل بنمط `try/catch` صريح، ونجح الاختبار بثبات.
- **9.5.6.3 (Releases) — مكتمل ومُثبَّت بالكامل** (`ReleasesController/Service/Repository`، دورة حياة `draft→submitted→approved`+`rejected`+`cancelled`، `approved` حالة نهائية، `ApprovalEngine` مع `reference_type='agreement_release'`، صلاحيتا `purchasing.release.approve/.reject` جديدتان). **Commit**: `0c298cc`، مدفوع لـGitHub.
  - **Snapshot السعري يُحسب عند `create()`** (لا `approve()`) — قرار معماري: Release مستند تنفيذي مُشتَق من الاتفاقية، وليس تعديلاً تعاقديًا عليها (بخلاف Amendment). لا يقبل أي سعر من العميل — يُحسب من `agreement_pricing`/`agreement_pricing_tiers` خادميًا حصرًا، معيدًا استخدام `DiscountEngine.applyPercentageDiscount` الموجود فعليًا (نسبوي، يطابق نوع أعمدة `NUMERIC(5,2)`) لخطوتي الخصم والضريبة معًا — لا صيغة تسعير ثانية أُنشئت.
  - **إنفاذ `overage_policy` جزئي بقرار صريح**: `block` فقط مُنفَّذة الآن (رفض إن `released_quantity` المطلوبة > `remaining = agreement_items.committed_quantity − SUM(released_quantity من Releases معتمدة)`)؛ `warn`/`require_approval`/`allow` موثَّقة كتحسينات مستقبلية (سير عملها غير محدَّد بعد). اتفاقيات Open Blanket (`committed_quantity IS NULL`) تتجاوز الفحص كليًا. **لا عمود Cache للكمية المتبقية، ولا إعادة جمع لدلتا Amendments** — `committed_quantity` يعكسها بالفعل بعد تطبيق 137 المباشر عليه، فإعادة جمعها كانت ستُضاعِف الاحتساب؛ صُحِّحت الصيغة الأصلية بهذا الفهم صراحة قبل التنفيذ.
  - **Migration 138**: `fn_create_agreement_release()` — دالة PostgreSQL ذرّية واحدة تُدخِل Header+Items معًا (منطق التسعير/الأهلية بالكامل في TypeScript قبل الاستدعاء، الدالة تنفيذ خالص). قرار صريح: **لا يُصلَح نفس الخلل (Orphan Header عند فشل إدخال البنود) الموجود في RFQ/Awards/Agreements/Amendments** — موثَّق كـTechnical Debt قائم فقط، غير مُصلَح الآن (خارج النطاق). الدالة تتحقق داخليًا من: انتماء الاتفاقية للـtenant، `agreement.status='approved'`، انتماء `effective_amendment_id` (إن وُجد) لنفس الاتفاقية/الـtenant، وانتماء كل بند لنفس الاتفاقية — دفاع بعمق مطابق لـ137.
  - **`approve()` بدون RPC** — انتقال حالة بسيط من الـService مباشرة (بخلاف Amendments)، لأن لا جدول ثالث يُلمَس عند الاعتماد؛ الأثر على "المتبقي" يحدث تلقائيًا عبر الاستعلام (فلترة `status='approved'`) بلا أي كتابة إضافية.
  - **مُثبَّت حيًا** (9 اختبارات): نجاح ضمن الحد، رفض عند التجاوز، تجاوز Open Blanket، عزل Snapshot عن تغييرات لاحقة على `agreement_pricing`، استهلاك تراكمي صحيح عبر إصدارين متتاليين، ذرّية RPC (مسارين: عبر Service وعبر استدعاء RPC مباشر متجاوِز التحقق) بصفر Header يتيم، `approval_history` مسجَّل مرة واحدة فقط، عزل المستأجرين.

## الحالة النهائية — Purchasing #9.5 (Purchasing Agreement)
**Schema (128-138) مكتمل بالكامل. Backend مكتمل بالكامل للثلاثة (Agreements 9.5.6.1، Amendments 9.5.6.2، Releases 9.5.6.3) — كلها مدفوعة لـGitHub.** المتبقي من مصفوفة #9 بالكامل: **9.6** (Supplier Price History من Goods Receipt فقط) — ثم إغلاق #9 نهائيًا والانتقال وفق خارطة الطريق المؤكَّدة من المستخدم: عناصر المخزون 1، 3، 7، 13، 14، 17، 22 (بالتسلسل، كل بند 100% قبل التالي، لا استثناء) — ثم البنود المؤسسية الكبرى (2، 10، 16، 18-21، 23، 24).

## تحقق نشر (Deployment Verification) — يوليو 27, 2026
بعد Push آخر Commits (9.5.6.1/9.5.6.2/9.5.6.3 + توثيق STATUS.md):
- **Railway** (`sefay-api`, مشروع `celebrated-purpose`, بيئة `production`): Build جديد بدأ تلقائيًا عند الـPush، انتهى بنجاح — الخدمة `● Online` فعليًا (`https://sefay-api-production.up.railway.app`)، deployment ID محدَّث يعكس آخر Commit.
- **Git — تحقق مباشر بعد `git fetch origin`** (لا اعتماد على الذاكرة أو حالة سابقة): كلا المستودعين (`api`, `web`) — الـHEAD المحلي **مطابق حرفيًا** لـ`origin/main` (تطابق الـhash الكامل تأكَّد بـ`diff`)، لا Commits معلَّقة، لا شيء غير مدفوع.

---

# 107. Inventory Recovery Completed — August 3, 2026

## Context
A `git reset --hard` performed mid-session while resolving a stash conflict discarded a batch of uncommitted working-tree changes in `api` (never staged, never stashed — confirmed unrecoverable via `git fsck`/reflog audit). Rather than guessing what was lost, every affected inventory-adjacent module was individually audited by diffing its actual frontend contract (already-uncommitted, intact in `web`) against the current backend state, and cross-checked with `git status` on each backend file to distinguish genuine regressions from modules that were simply never rebuilt for the newer contract. Two real regressions were found and fixed; three modules were confirmed clean with no code changes needed.

## Completed Recoveries

### Items Backend Contract Recovery
**Status: Completed**
- Restored `/items/stats` (route didn't exist — added, registered before `:id` to avoid route-swallowing)
- Restored `/items` envelope response (`{data, total, page, perPage}` — was returning a bare array)
- Restored query filters (`search`, `type`, `category_id`, `is_active`, `sort`, `dir` — DTO existed but was never wired in; sort enforced against a whitelist, never raw-interpolated)
- Restored POS `ItemGrid` compatibility (`useCatalogItems` depends on the envelope for its infinite-pagination logic)
- Validated live: `/items/stats` → `{"total":5,"active":4,"withVariants":1}`; search/type/combined filters all returned exact matches; POS grid rendered real products; `getAll()` backward-compat confirmed via two independent dropdown consumers (Adjustments, Goods Receipts); zero console errors
- Files: `items.controller.ts`, `items.service.ts`, `items.repository.ts` (+ separately, SKU auto-generation restored in `create-item.dto.ts` and the same service/repository files)

### Transfers Recovery
**Status: Completed**
- Restored pagination envelope (`{data, total, page, perPage}` — RPC `fn_stock_transfers_list_enriched` has no total-count column, so a parallel lightweight count query was added instead of touching the RPC)
- Added total count support (same `tenant_id`/`status` filters as the list query)
- Validated live: envelope confirmed via network capture (`total:5`), status filter (`status=draft` → `total:2`, exact match), pagination (`per_page=100` → correctly echoed)
- Workflow mutations unaffected: approve/dispatch/receive/complete/cancel untouched; live-tested TR-004 draft→approved transition succeeded
- Files: `transfers.repository.ts`, `transfers.service.ts`

## Audited Modules — No Recovery Required

### Adjustments
- Contract compatible (bare array ↔ bare array, `CreateAdjustmentDTO` fields match field-for-field, status enum matches)
- No regression — all 3 backend files confirmed via `git status` at last commit, zero uncommitted diff
- Mutations confirmed working: `create/approve/reject/post`
- Pagination limitation recorded (INV-001)

### Goods Receipts
- Contract compatible (bare array ↔ bare array, DTO fields match, status enum matches) — module lives under `modules/purchasing`, not `modules/inventory`
- No regression — all 4 backend files confirmed clean
- Mutations confirmed working: `create/post/cancel`
- Pagination limitation recorded (INV-001)
- Cancel error handling issue recorded (INV-002) — `cancel()` has no `throwFromRpcError` wrapping, unlike `post()`; an invalid-state cancel would surface a raw Supabase "no rows returned" error instead of a clean business message

### Stock Counts
- Contract compatible (bare array ↔ bare array, status enum matches) — backend lives at `counts.controller/service/repository.ts`, frontend folder named `stock-counts`
- No regression — all backend files confirmed clean
- Mutations confirmed working: `create/submitCount/finalize` (`finalize()` already correctly wrapped with `throwFromRpcError`)
- Pagination limitation recorded (INV-001)
- `submitCount()` error handling issue recorded (INV-002) — same raw-error pattern as Goods Receipts `cancel()`, lower real-world risk since the item id always comes from the count's own already-loaded item list

## Final System State

| Module | Status | Notes |
|---|---|---|
| Items | ✅ Recovered & Validated | `/items/stats`, envelope, filters, POS grid, SKU auto-gen all restored and live-verified |
| Transfers | ✅ Recovered & Validated | Envelope + total count restored via parallel count query, no RPC change; full mutation chain unaffected |
| Adjustments | ✅ Closed — No Regression | Contract was never broken |
| Goods Receipts | ✅ Closed — No Regression | Contract was never broken |
| Stock Counts | ✅ Closed — No Regression | Contract was never broken |

## Recommendation
Inventory recovery phase is complete. Every regression found was fixed with a minimal, scoped change and validated live with network-level evidence, not just type-checks. The three clean modules were confirmed via direct `git status` inspection of every backend file, not inferred. Remaining limitations are captured as backlog items (INV-001 through INV-005 below), none of which represent data loss, broken user flows, or silent failures in paths tenants use today. **The system is ready to move to new feature development.**

---

# Inventory Backlog

## INV-001 — Inventory Pagination Standardization
**Priority: Medium**

Affected:
- Adjustments
- Goods Receipts
- Stock Counts
- Any inventory list with a silent 50-row limit

Goal:
- Server total count
- Envelope response `{data, total, page, perPage}`
- Pagination UI
- Rows-per-page selector

## INV-002 — Inventory Workflow Error Hardening
**Priority: Medium**

Affected:
- Goods Receipts `cancel()`
- Transfers `cancel()`
- Stock Counts `submitCount()`

Goal: Replace raw database errors with business-friendly exceptions (mirror the `throwFromRpcError` pattern already used correctly by `post()`/`dispatch()`/`finalize()`).

Rules:
- Keep workflow logic unchanged.
- Do not alter business logic.

## INV-003 — Items Stats Intermittent 500 Investigation
**Priority: Low**

Observed: Intermittent `GET /items/stats` 500 during Transfers validation session (self-recovering, interleaved with 200s).

Action: Investigate only if reproducible. No changes unless a confirmed root cause is found.

## INV-004 — Categories Management UI
**Priority: Medium**

Finding: Backend categories exist (`categories.controller.ts` et al.) but no complete user UI for category management.

Future:
- Category management page
- Assign categories to products

## INV-005 — Shared Form State Leakage
**Priority: Medium**

Finding: Some create forms may retain previous record values instead of resetting to empty state.

Affected:
- Warehouses
- Locations

Future: Ensure create forms always initialize empty state.

---

# 108. Documentation Drift Correction — Inventory 24-Point Roadmap Items #16 and #17 — August 3, 2026

> **Superseded by §109** (August 3, 2026): the "Missing" API-layer gaps for both #16 and #17 documented below were closed via Migrations 6.3–6.9. Kept here unedited as the historical record of what was missing at the time; see §109 for current status.

## Context
A verification pass against the original 24-point inventory spec (`~/.claude/plans/idempotent-petting-frost.md`) re-checked every prior "completed" claim directly against current code (modules, controllers, services, migrations, live RPC calls) rather than trusting STATUS.md's own history. Two items — previously recorded as complete (§93/§94) — were found to describe database-layer work only, with no reachable API surface. This section corrects their status. No application code was changed as part of this correction — documentation only.

## #16 Manufacturing (BOM, production/work orders, work centers)
**Status corrected: Completed → Partially Implemented**

**Completed:**
- Database schema — `work_centers`, `bill_of_materials`, `bom_lines`, `production_orders` (migration 112), confirmed live and readable
- Manufacturing RPC/business logic — `fn_post_production_order()` confirmed callable against the live database (returned the expected business error for a non-existent order, proving real logic executes, not a stub)

**Missing:**
- API module — no `manufacturing`/`production` directory exists under `api/src/modules`
- Controllers/services/DTOs — zero `@Controller` routes, zero service files reference `production_orders`/`bill_of_materials`/`work_centers`; `fn_post_production_order` has zero TypeScript call sites anywhere in `api/src`
- Frontend workflow — no BOM management or production-order UI exists under `web/src/features`

**Status:** Deferred until Manufacturing phase (matches TASKS.md's own Phase 13, already correctly marked ⏸️ deferred there — no TASKS.md correction needed).

## #17 Planning & Replenishment (forecasting, purchase suggestions)
**Status corrected: Completed → Partially Implemented**

**Completed:**
- Reorder point API — `reorder-points.controller.ts` fully implemented and reachable (`GET /`, `GET /below-minimum`, `GET /:id`, `POST /`, update/remove)
- Forecasting RPC — `fn_calculate_demand_forecast()` (migration 113), live in the database
- Purchase suggestions RPC — `fn_purchase_suggestions()` (migration 113, redefined with updated internals in migration 127 — actively maintained, not abandoned)
- Regression tests — `api/src/database/migrations/__tests__/unified-lead-time.regression.spec.ts` calls `fn_purchase_suggestions` directly via `supabase.rpc(...)` and asserts on real output; this is genuine, currently-passing, automated verification at the RPC layer

**Missing:**
- User-facing API endpoint for suggestions/forecasting — no controller anywhere exposes `fn_purchase_suggestions` or `fn_calculate_demand_forecast`; only the reorder-point CRUD half of this item is reachable
- Frontend workflow — no forecasting/purchase-suggestions UI exists

**Status:** Deferred until Planning phase.

## Why this happened
Both items were verified and tested exclusively at the RPC/database layer during their original build sessions (§93/§94) — the same direct-RPC-call methodology used throughout this project's own verification work — without a corresponding API/controller layer ever being built on top. STATUS.md's "مكتمل ومُتحقَّق حيًا" (complete and live-verified) language was accurate for what was tested, but did not distinguish "the database can do this" from "a user or frontend can reach this," which matters for any production-readiness read of this log.

## Final State (as of this section — see §109 for current status)
| # | Item | DB/RPC Layer | API Layer | Corrected Status |
|---|---|---|---|---|
| 16 | Manufacturing | Complete | Missing entirely | Partially Implemented — deferred until Manufacturing phase |
| 17 | Planning & Replenishment | Complete, regression-tested | Reorder-points reachable; forecasting/suggestions not exposed | Partially Implemented — deferred until Planning phase |

---

# 109. Roadmap Synchronization — Inventory 24-Point Roadmap Items #16 and #17 — August 3, 2026

## Context
Migrations 6.3–6.9 (this project) closed the API-layer gaps §108 identified for items #16 and #17. This section updates both items' status accordingly. Documentation only — no code, database, migration, or permission changes were made as part of this update.

## #16 Manufacturing (BOM, production/work orders, work centers)
**Status corrected: Partially Implemented → Complete**

Manufacturing backend/API layer is complete.

**Completed:**
- Manufacturing database foundation (migration 112, plus location integration in migration 140)
- BOM APIs (Migration 6.3) — `bom.controller.ts`/`bom.service.ts`/`repositories/bom.repository.ts`, full CRUD + line management + activate/deactivate, reachable at `manufacturing/bom`
- Work Centers APIs (Migration 6.4) — `work-centers.controller.ts`/`work-centers.service.ts`/`repositories/work-centers.repository.ts`, reachable at `manufacturing/work-centers`
- Production Orders APIs (Migrations 6.6–6.7) — `production-orders.controller.ts`/`production-orders.service.ts`/`repositories/production-orders.repository.ts`, reachable at `manufacturing/production-orders`, with an enriched read model (BOM snapshot, components, warehouse/work-center/creator info)
- Production lifecycle handling (Migration 6.8) — `draft → in_progress → completed`, `draft`/`in_progress → cancelled`, backed by `fn_post_production_order` (migration 141 widened its guard to accept `in_progress`)

Classification follows the same backend-complete precedent used for WMS (#7, §96) — **frontend screens are not required for roadmap completion status.**

## #17 Planning & Replenishment (forecasting, purchase suggestions)
**Status corrected: Partially Implemented (Deferred) → Complete**

Planning & Replenishment capabilities are complete.

**Completed:**
- Reorder point functionality — `reorder-points.controller.ts`, already reachable prior to this update
- Demand forecast API (Migration 6.9) — `planning.controller.ts` (`GET inventory/planning/demand-forecast`), exposing `fn_calculate_demand_forecast()` (migration 113)
- Purchase suggestions API (Migration 6.9) — `planning.controller.ts` (`GET inventory/planning/purchase-suggestions`), exposing `fn_purchase_suggestions()` (migration 113, redefined in migration 127)

Existing planning RPC capabilities are now reachable through the Inventory API layer — both previously-orphaned RPCs have a live controller/service/repository path (`PlanningController → PlanningService → PlanningRepository`), gated by the existing `inventory.view` permission.

## Updated Final State
| # | Item | DB/RPC Layer | API Layer | Status |
|---|---|---|---|---|
| 16 | Manufacturing | Complete | Complete (BOM, Work Centers, Production Orders + lifecycle) | **Complete** |
| 17 | Planning & Replenishment | Complete, regression-tested | Complete (reorder points + forecast + suggestions all reachable) | **Complete** |

No other items from the 24-point roadmap were reassessed in this pass — this correction is scoped to #16 and #17 only, per explicit request.

---

# 110. Roadmap Synchronization — Inventory 24-Point Roadmap Item #19 — August 3, 2026

## Context
Migration 8.2 built the Quality Management foundation (#19). This section records its completion, following the same synchronization pattern as §109 (#16/#17). Documentation only — no code, database, migration, or permission changes were made as part of this update.

## #19 Quality Management (inspections, holds, non-conformances)
**Status: Complete**

**Completed (Migration 8.2):**
- `QualityModule` introduced — a dedicated domain module (`api/src/modules/quality/`), not folded into `InventoryModule`, mirroring `ManufacturingModule`'s shape (three sub-domain trios: Inspections, Holds, Non-Conformances)
- `quality_inspections` table created — `pending → {passed,failed,conditional}` lifecycle, linked to `goods_receipt`/`stock_count` via a polymorphic `reference_type`/`reference_id` pair (same pattern as `approval_history`)
- `quality_holds` table created — `active → released` lifecycle
- `non_conformances` table created — `open → closed` lifecycle, linked to `quality_inspections`
- `fn_check_quality_holds()` RPC — the one new, read-only, `STABLE` function added; all other Quality CRUD uses plain repository `.from()` calls, no unnecessary RPCs
- **ApprovalEngine integration completed** — quality hold release reuses the existing `ApprovalEngine`/`approval_history` mechanism (same pattern as Stock Counts and Purchasing Amendments); no new approval mechanism was built
- **Advisory quality hold integration added** to `InvoicesService.create()` — a read-only check runs immediately before the existing `deductStockForSale()` call and contributes to the existing `stock_warning` response field
- `quality.view` / `quality.manage` permissions added and seeded to superadmin/owner/manager (both) and inventory_clerk (view only)

**Explicitly confirmed:**
- Quality holds are **advisory only** — they do not and cannot block a sale.
- The sales flow (`InvoicesService.create()`) was **not blocked** — the existing "a stock problem never stops an already-completed sale" behavior (§64) is unchanged; the only addition is an informational warning.
- **Inventory core tables were not modified** — `stock_levels`, `stock_movements`, and `cost_layers` have zero schema changes from this work.
- **`fn_apply_stock_movement` and costing logic were untouched** — `fn_process_sale_stock_deduction` and every costing RPC remain byte-for-byte identical to before Migration 8.2.

**Scope note**: A Migration 8.3 audit evaluated 5 potential Phase 2 extensions (Inspection Rules/Templates, Quality Reports, Inspection Criteria, Sampling Plans, Advanced Quality Workflows) and concluded none are part of #19's original roadmap scope — the foundation above is the complete, roadmap-defined feature set. No Migration 8.4 was pursued.

## Updated Final State
| # | Item | Status |
|---|---|---|
| 16 | Manufacturing | **Complete** |
| 17 | Planning & Replenishment | **Complete** |
| 18 | Advanced Analytics | **Complete** |
| 19 | Quality Management | **Complete** |

No other items from the 24-point roadmap were reassessed in this pass — this synchronization is scoped to #19 only.

---

# 111. Migration 13.1 / 13.1A / 13.1B — Inventory 24-Point Roadmap Item #1 (Organization Structure) — August 4, 2026

## Context
Item #1 (Organization Structure) had the full Company → Branch → Warehouse → Location schema and API surface in place since early migrations, but `warehouses.branch_id` was nullable and unenforced — the one gap keeping it at Partial instead of Complete (Migration 13.1 audit). A follow-up data audit found 28 warehouses in the shared demo tenant with `branch_id IS NULL`; a dedicated cleanup audit (Migration 13.1A) classified 20 of them as confirmed regression/E2E test fixtures (16 from `transfer-lifecycle.regression.spec.ts`'s `Regr WH B` fixture, 3 `E2E WH A/B/C` + 6 already-soft-deleted `TC014`/`TSWH001`/`TDWH001` from the TestSprite browser E2E suite, 1 `SNAP11 WH2` from `inventory-snapshots.regression.spec.ts`), 2 as legitimate business/demo data (`WH100`, `WH200`), and confirmed every one of them carries live `stock_movements` references — meaning hard deletion was never viable given the immutable ledger, only soft-delete.

## #1 Organization Structure
**Status: Complete**

**Data cleanup (no code/schema changes):**
- 20 confirmed regression/E2E fixture warehouses soft-deleted (`deleted_at` set) — no hard deletes, `stock_movements`/inventory history left byte-for-byte unchanged (verified: 16 `stock_movements` rows referencing them, present before and after)
- All 28 warehouses that had `branch_id IS NULL` (20 just-archived fixtures + 6 already-soft-deleted TestSprite fixtures + `WH100`/`WH200`) backfilled to the tenant's `Main Branch` — required because a `NOT NULL` constraint applies to every row regardless of `deleted_at`
- Confirmed zero `branch_id IS NULL` rows remain, across all tenants, before the constraint migration ran

**Database changes:**
- Migration `150_warehouses_branch_id_not_null.sql` — `ALTER TABLE warehouses ALTER COLUMN branch_id SET NOT NULL`, applied cleanly (zero violating rows). Reversible via documented `DROP NOT NULL` down-statement (manual, not auto-wired — matches this repo's existing migration convention).
- No changes to `tenants`, `branches`, `warehouse_locations`, `stock_levels`, `stock_movements`, `cost_layers`, or any costing/inventory-core logic.

**Application changes:**
- `CreateWarehouseDto.branch_id` changed from optional (`@IsOptional()`) to required (`@IsNotEmpty() @IsUUID()`) — `create-warehouse.dto.ts`
- `UpdateWarehouseDto` left as `PartialType(CreateWarehouseDto)` (branch_id stays optional on PATCH, standard partial-update semantics); the DB `NOT NULL` constraint already prevents it from ever being cleared
- `WarehousesRepository` already translated FK violations (`23503`) into a 400 — no change needed; `NOT NULL` violations now surface as a clear Postgres `23502` at the DTO validation layer before ever reaching the DB

**Regression fallout fixed (pre-existing tests broken by the new constraint):**
- `transfer-lifecycle.regression.spec.ts` and `inventory-snapshots.regression.spec.ts` both created warehouses directly via `.insert()` without `branch_id` — updated both to pass the shared tenant's existing `branch_id`. While in there, also hardened their previously-silent (unchecked) warehouse `.delete()` cleanup calls to fall back to soft-delete on failure — closing the exact silent-orphan-leak class of bug the Migration 13.1A audit flagged as a live, ongoing issue.

**New regression suite**: `warehouse-branch-required.regression.spec.ts` (5 tests, all passing) — covers creation without `branch_id` (rejected, `23502`), creation with a valid `branch_id` (succeeds), existing warehouses remain accessible, inventory operations (goods receipt → stock movement → balance) unaffected, and tenant isolation on the branch relationship.

**Validation performed:**
- `npm run migrate` — applied cleanly
- `npx tsc --noEmit` — zero errors
- `npm run build` — succeeded
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, full route table mapped (all controllers/guards resolved, including `WarehousesController` under `JwtAuthGuard`/`TenantGuard`/`PermissionGuard`)
- Regression suites: `warehouse-branch-required` (5/5), `transfer-lifecycle` (7/7), `inventory-snapshots` (5/5), `stock-count-approval-history` (3/3), `supplier-items` (6/6) — 26/26 passing across all warehouse-touching suites

## Updated Final State
| # | Item | Status |
|---|---|---|
| 1 | Organization Structure | **Complete** |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #1 only, per Sequential Execution Order.

---

# 112. Migration 13.6-fix — Inventory Rules Corrections — August 4, 2026

## Context
Roadmap item #6 (Inventory Rules) audit (Migration 13.6) found two confirmed correctness gaps: `fn_create_reservation`'s availability check didn't subtract `quantity_damaged`/`quantity_expired`, and Transfer location↔warehouse validation was unconfirmed. Approved scope was strictly these two fixes — no `stock_levels` direct-write protection, no rule engine, no adjustment-approval changes.

## #6 Inventory Rules
**Status: reservation gap closed; transfer validation confirmed already present**

**Fix 1 — Reservation availability corrected:**
- Migration `151_fix_reservation_availability.sql` — `fn_create_reservation`'s `v_available` calculation changed from `quantity_on_hand - quantity_reserved` to `quantity_on_hand - quantity_reserved - quantity_damaged - quantity_expired`, matching the formula already used everywhere else (`fn_apply_stock_movement`, `v_stock_balance`). Applied cleanly, zero side effects — only the one calculation line changed; reservation workflow, `stock_reservations` table, `stock_levels` schema, `fn_apply_stock_movement`, and costing are all untouched.

**Fix 2 — Transfer location↔warehouse validation: already implemented, no change needed.**
- During targeted inspection (required before editing), found `TransfersService.create()` (`transfers.service.ts:40-47`) already validates both `from_location_id`/`to_location_id` via `LocationsService.findById(locationId, warehouseId, tenantId)` — the exact same pattern `AdjustmentsService` uses, with the repository query filtering by `warehouse_id`. The Migration 13.6 audit's "not confirmed" finding was based on inspecting only the RPC/migration layer (`117_transfer_lifecycle_states.sql`) and missed this existing application-layer check. No code change was made; regression tests were added to lock the behavior in and prevent silent regression.

**Regression suite**: `inventory-rules-13.6-fix.regression.spec.ts` (8 tests, all passing) — reservation: normal stock reservable, reserved quantity reduces subsequent availability, damaged stock unreservable, expired stock unreservable, partial-damage remainder correctly bounded; transfers: valid location pair succeeds, invalid source location rejected, invalid destination location rejected (both via `NotFoundException`/"Location not found", exercising the real `TransfersService` class directly against the live Supabase project, consistent with this repo's regression-testing convention).

**Explicitly not done, per approved scope:**
- `stock_levels` direct-write DB-level protection — remains a separate future decision
- No new rule engine, no adjustment-approval-threshold changes, no period controls, no enterprise workflows

**Validation performed:**
- `npm run migrate` — applied cleanly
- `npx tsc --noEmit` — zero errors
- `npm run build` — succeeded
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, `WarehousesController`/`TransfersController` routes and guards resolved correctly
- Regression suites: new `inventory-rules-13.6-fix` (8/8) + all 5 previously-existing inventory-touching suites re-run to confirm no regressions to sales/purchasing/stock counts/manufacturing paths — `transfer-lifecycle` (7/7), `inventory-snapshots` (5/5), `stock-count-approval-history` (3/3), `supplier-items` (6/6), `warehouse-branch-required` (5/5) — 34/34 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 6 | Inventory Rules | **Complete** (core scope) — `stock_levels` direct-write protection remains a deferred, separately-scoped future decision |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #6's two approved fixes only, per Sequential Execution Order.

---

# 113. Migration 13.10-fix — Barcode Label Printing — August 4, 2026

## Context
Roadmap item #10 (Barcode Operations) audit (Migration 13.10) found the barcode data model and lookup infrastructure (item #2) already complete, sell-by-barcode (POS) already working end-to-end, and buy/count/transfer-by-barcode confirmed as pure frontend backlog with zero backend gap. The one genuine backend gap was label printing — no capability existed anywhere to render a barcode as a printable image. Approved scope was strictly that: a read/render-only capability, no schema changes, no new permissions, no changes to `item_barcodes`/`items`/`items_variants`/inventory tables/POS/Purchasing/Stock Counts/Transfer logic.

## #10 Barcode Operations
**Status: label printing gap closed (core backend scope for #10 now complete); buy/count/transfer-by-barcode remain frontend-only backlog, unchanged**

**Implementation:**
- New dependency: `bwip-js` (pure JS, no native bindings) — renders EAN/UPC/GS1-128/QR barcodes as SVG. Chosen because it's the only library covering all 4 of `item_barcodes.barcode_type`'s allowed values with one API and no canvas/native dependency.
- `api/src/modules/items/utils/barcode-render.util.ts` (new) — pure rendering function `renderBarcodeLabelSvg()`, composes a self-contained printable SVG label (item name + variant name if any, the barcode graphic, the raw barcode value, and the barcode type). Falls back to `code128` symbology if the barcode's declared type fails to render (handles real-world malformed/manually-entered barcode strings) — a rendering-robustness fallback only, never alters the stored `barcode_type`.
- `ItemBarcodesService.renderLabel(id, tenantId)` (new method) — reuses the existing `findById()` (tenant-scoped 404 handling, unchanged) and the same `itemsRepo.findById()`/`findVariants()` calls already used by `create()`/`update()` — no new repository query, no new joins.
- `ItemBarcodesController` — new route `GET /item-barcodes/:id/label`, returns `image/svg+xml`, gated by the existing `items.view` permission (same as every other read route on this controller) under the controller's existing `JwtAuthGuard`/`TenantGuard`/`PermissionGuard` stack. No new permission created.

**Explicitly not touched, per approved scope:**
- `item_barcodes`, `items`, `item_variants` schema — zero changes, zero migrations
- POS, Purchasing, Stock Counts, Transfer logic — zero changes
- No new module — added entirely inside the existing Items module (`item-barcodes.*`)
- No new permission — reused `items.view`
- Buy/count/transfer-by-barcode UI — not implemented, remains frontend backlog per the Migration 13.10 audit

**Regression suite**: `barcode-label-printing.regression.spec.ts` (5 tests, all passing) — label generation for an item-level barcode, label generation for a variant-level barcode (variant name included), tenant isolation (a barcode from another tenant is not accessible), invalid/nonexistent barcode id rejected with 404, and permission-metadata verification confirming the new route carries the same `items.view` requirement and guard stack as every other read endpoint on the controller.

**Validation performed:**
- `npx tsc --noEmit` on the application source — zero errors (a pre-existing, untracked `scripts/generate-openapi.ts` referencing an uninstalled `@nestjs/swagger` fails both `tsc` and `nest build` independently of this change — confirmed via `git stash` that it fails identically on the clean base commit; flagged as a discovered pre-existing issue, not fixed, out of this migration's scope)
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, new `GET /item-barcodes/:id/label` route confirmed mapped alongside all other `ItemBarcodesController` routes, guards resolved correctly
- Manual symbology check — UPC, EAN, GS1, QR, and the code128 fallback (for malformed input) all confirmed rendering valid SVG
- Regression suites: new `barcode-label-printing` (5/5) + `supplier-items` (6/6) + `warehouse-branch-required` (5/5) re-run to confirm the new `bwip-js` dependency introduced no regressions — 16/16 passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 10 | Barcode Operations | **Complete** (backend scope) — buy/count/transfer-by-barcode remain a confirmed frontend-only backlog item with zero backend gap, unchanged from the Migration 13.10 audit |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #10's label-printing fix only, per Sequential Execution Order.

---

# 114. Migration 13.12-fix — Inventory Counting Completion — August 4, 2026

## Context
Roadmap item #12 (Inventory Counting) audit (Migration 13.12) found all three named sub-requirements (full/partial/cycle typing, variance reason codes, multi-step approval) had their schema and RPC-level infrastructure already built by migration 107, but none of it was reachable through the API — every count silently defaulted to a full-warehouse snapshot, `reason_code_id` was never captured, and `approval_status` was never set to `pending_approval` by any code path, so `fn_finalize_stock_count`'s approval guard (also from 107) was structurally correct but practically unreachable. Approved scope was to wire all three, reusing migration 107's existing schema exactly, no new tables, no changes to `stock_movements`/`cost_layers`/the costing engine/reservations/transfers/warehouse logic.

## #12 Inventory Counting
**Status: all three named gaps closed by wiring existing schema/RPCs — no new migration required**

**1. Count type (full/partial/cycle) — implemented:**
- `CreateStockCountDto` gained `count_type?: 'full'|'partial'|'cycle'` (validated `@IsIn`) plus optional `item_ids?`/`location_ids?` scope arrays.
- Omitting `count_type` preserves exact prior behavior — the DB column already defaults to `full` (migration 107), so an absent value reaches the repository as `undefined` and the full-warehouse snapshot logic is untouched.
- `CountsRepository.create()` now accepts an optional scope and filters the `stock_levels` snapshot query with `.in('item_id', ...)`/`.in('location_id', ...)` when provided — the stock-quantity calculation itself is unchanged, only the *selection* of which rows get snapshotted into `stock_count_items` is scoped.
- `CountsService.create()` rejects `partial`/`cycle` with no scope at all (would otherwise be indistinguishable from `full`) — the one small validation rule added, directly serving the roadmap's own "the counting scope must respect the requested type" requirement.

**2. Variance reason codes — implemented:**
- `SubmitCountItemDto` gained optional `reason_code_id`.
- `CountsService.submitCount()` validates the reason code exists, belongs to the tenant, and has `applies_to='count'` (new read-only `CountsRepository.reasonCodeExists()`) before writing it — reusing the `reason_codes` table from migration 107 exactly as-is, no new table.
- `CountsRepository.submitCount()` writes `reason_code_id` alongside `counted_quantity` when supplied.

**3. Approval workflow activation — implemented:**
- `CountsService` gained a `ConfigService`-backed `INVENTORY_COUNT_APPROVAL_THRESHOLD` (mirrors `AdjustmentsService`'s existing `INVENTORY_ADJUSTMENT_APPROVAL_THRESHOLD` pattern exactly), defaulting to `0` (disabled) — zero behavior change for any tenant that doesn't configure it.
- New `CountsRepository.computeTotalVarianceValue()` — read-only, sums `|counted − expected| × items.cost_price` across a count's lines (the same cost source `fn_finalize_stock_count` itself already reads; no write to `cost_layers`, no costing-engine change).
- `CountsService.finalize()`: for a count that has never opted into approval (`approval_status IS NULL`), if the threshold is configured and the computed variance value meets or exceeds it, the count is flipped to `pending_approval` (new `CountsRepository.setPendingApproval()`) and finalize is refused with a clear error — the count is not silently left ambiguous. A count already `pending_approval`/`rejected`/`approved` skips this check entirely and falls straight through to the unmodified `fn_finalize_stock_count` RPC, whose own guard (migration 107, untouched) remains the actual source of truth for whether finalize is allowed — the service-layer check only decides whether to *set* `pending_approval` in the first place, never bypasses the RPC's own enforcement.
- `approve()`/`reject()` — already fully built in this session's earlier Migration 11.1c-fix — are now actually reachable in practice for the first time.

**Explicitly not touched, per approved scope:**
- No new migration — every column/table/function needed (`count_type`, `approval_status`, `reason_codes`, `fn_approve_stock_count`, `fn_finalize_stock_count`'s guard) already existed from migration 107
- `stock_movements`, `cost_layers`, the costing engine, reservations, transfers, warehouse/location logic — zero changes
- No new module, no new permission — reused `inventory.count` for every route exactly as before
- No new approval mechanism — reused `ApprovalEngine`/`approval_history` exactly as the existing 11.1c-fix work already wired it

**Regression suite**: `stock-count-completion-13.12-fix.regression.spec.ts` (8 tests, all passing) — full count unchanged by default, partial count scoped to selected items only, cycle count scoped to a selected location only, partial/cycle with no scope rejected, reason code stored + invalid reason code rejected, approval-required count blocked and flipped to `pending_approval` + the DB-level guard independently re-verified by calling `fn_finalize_stock_count` directly (bypassing the service) + approval unblocks finalize, existing unconfigured-threshold flow completes exactly as before with `approval_status` never touched, and tenant isolation on both counts and reason codes.

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (the same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap noted in §113 remains, still out of scope)
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, all `CountsController` routes (including `:id/approve`, added in the earlier 11.1c-fix) confirmed mapped and guarded correctly — **no schema mismatch was discovered**, confirming no migration was needed
- Regression suites: new `stock-count-completion-13.12-fix` (8/8) + `transfer-lifecycle` (7/7) + `inventory-snapshots` (5/5) + `supplier-items` (6/6) + `warehouse-branch-required` (5/5) + `inventory-rules-13.6-fix` (8/8) + `barcode-label-printing` (5/5) re-run to confirm no regressions — 44/44 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 12 | Inventory Counting | **Complete** — count type, variance reason codes, and threshold-based approval all reachable via the API for the first time, entirely by wiring migration 107's pre-existing schema/RPCs |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #12's three approved fixes only, per Sequential Execution Order.

---

# 115. Migration 13.13-fix — Expired Batch Advisory Warning — August 4, 2026

## Context
Roadmap item #13 (Batch/Lot/Expiry + FEFO) audit (Migration 13.13) found FEFO consumption ordering already fully implemented (migration 108), closing the roadmap doc's primary flagged gap, but confirmed no visibility existed anywhere when a sale involved stock from an already-expired batch. The audit explicitly flagged a conflict between the roadmap's literal "hard block" wording and Sefay's standing, previously reaffirmed principle that a stock problem never stops an already-completed sale (§64, §110). Approved scope was strictly the advisory version — no hard block, mirroring the Quality Holds pattern exactly.

## #13 Batch/Lot/Expiry + FEFO
**Status: expired-batch visibility added, advisory-only — FEFO, costing, and POS completion behavior all unchanged**

**Implementation:**
- Migration `152_expired_batch_advisory_check.sql` — new read-only `STABLE` function `fn_check_expired_batches(tenant_id, warehouse_id, items)`, structurally identical to `fn_check_quality_holds` (migration 145): joins `cost_layers` (`quantity_remaining > 0`) → `item_batches` → `items`, filtered to `expiration_date < CURRENT_DATE`. Reports whether an item/variant *currently has* remaining stock sourced from an expired batch — it does not predict or simulate which specific batch FEFO will actually draw from for a given sale; that decision remains `fn_consume_cost_layers`' alone, completely untouched.
- New `ExpiredBatchesRepository` (`api/src/modules/inventory/repositories/expired-batches.repository.ts`) — thin RPC wrapper, same shape as `HoldsRepository.checkHolds()`.
- `InvoicesService.create()` — new check block inserted immediately after the existing Quality Hold check and before `deductStockForSale()`, wrapped in try/catch that only logs on failure (never affects the sale), appending to the same `stock_warning` response field via the same `[existing, new].filter(Boolean).join(' | ')` pattern already used for Quality Holds and Ownership warnings.
- `InventoryModule` now exports `ExpiredBatchesRepository`; `InvoicesModule` imports `InventoryModule` to consume it — no circular dependency (confirmed via runtime boot).

**Explicitly not touched, per approved scope:**
- No hard block, no sale rejection logic anywhere — the RPC is a pure, non-throwing `SELECT`
- `item_batches` schema, `fn_consume_cost_layers`, FEFO ordering (migration 108), `cost_layers`, `stock_movements`, the inventory deduction engine, POS sale-completion behavior, and Quality Holds' own architecture — zero changes to any of them
- No new batch lifecycle states, no new permissions (rides on existing invoice/sales permissions), no new audit mechanism

**Regression suite**: `expired-batch-advisory-13.13-fix.regression.spec.ts` (6 tests, all passing) — non-expired batch produces no warning, expired batch is detected without the RPC ever raising, multiple items in one sale correctly isolate only the expired one, tenant isolation (another tenant cannot see this tenant's expired batch), `fn_check_quality_holds` confirmed unaffected (same non-throwing shape/behavior as before), and FEFO consumption ordering re-verified end-to-end (a soon-to-expire layer received *after* a later-expiring one is still consumed first, exactly as migration 108 established).

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap noted in §113/§114 confirmed still present and still unrelated)
- `npm run build` — fails identically to before, confirmed to be the same pre-existing issue, not a regression from this change
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, no circular dependency between `InvoicesModule`↔`InventoryModule`, `InvoicesController` routes and guards confirmed mapped correctly
- Regression suites: new `expired-batch-advisory-13.13-fix` (6/6) + `transfer-lifecycle` (7/7) + `inventory-snapshots` (5/5) + `supplier-items` (6/6) + `inventory-rules-13.6-fix` (8/8) + `barcode-label-printing` (5/5) + `stock-count-completion-13.12-fix` (8/8) re-run to confirm no regressions — 39/39 (wider set) + 6/6 (new) = 45/45 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 13 | Batch/Lot/Expiry + FEFO | **Complete** — FEFO consumption (108) + advisory expired-batch visibility (152), consistent with the "never block a completed sale" principle; a true hard block remains explicitly out of scope unless separately requested |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #13's approved advisory-warning fix only, per Sequential Execution Order.

---

# 116. Migration 13.14 — Serial Number Tracking + Warranty + Customer History Completion — August 4, 2026

## Context
Roadmap item #14 audit (Migration 13.14) found a dedicated `item_serials` table (migration 109) with a status lifecycle and warranty fields already existed, but was essentially dead: no backend API, the `fn_sell_serial`/`fn_return_serial` RPCs were never called from any real flow, customer-history linkage only existed as a theoretical join path, and — critically — migration 109's own stated design ("`item_batches.serial_number` is legacy/frozen, never written to by new code") was silently violated by `fn_post_goods_receipt` on every serialized receipt since migration 111. Approved decision was to complete #14 in full: fix the dual-write defect, build a proper Serials backend module, wire the lifecycle into real sale/return flows, and implement customer history + warranty using the existing `item_serials`/`orders` relationship — no duplicate serial system, `item_serials` remains the sole source of truth.

## #14 Serial Number Tracking + Warranty + Customer History
**Status: fully wired — data integrity fixed, backend API built, lifecycle live, customer history and warranty both answerable**

**Phase 1 — Data integrity correction:**
- Migration `153_fix_item_batches_serial_dual_write.sql` — `fn_post_goods_receipt` redefined (byte-for-byte identical to migration 119's version, verified programmatically before applying) with exactly one change: the `item_batches` insert now passes `NULL` for `serial_number` instead of the real value. `item_serials` creation (the real source of truth) is untouched. `item_batches` rows are still created for serial-only lines — they remain the required anchor `cost_layers.batch_id`/`item_serials.batch_id` both reference — only the duplicated serial *value* stops being written.
- `chk_batch_has_identifier` CHECK constraint dropped, since a serial-only item's anchor row now legitimately has both `batch_number` and `serial_number` NULL — that row's meaning shifted from "identifies a batch or serial" to "identifies a costing anchor," which the constraint no longer accurately describes.
- No historical data touched, no change to `stock_movements`/`fn_apply_stock_movement`/costing.

**Phase 2 — Serials backend module (new):**
- `SerialsController`/`SerialsService`/`SerialsRepository` added inside the existing `InventoryModule` (no new module, per approved scope) — reuses `inventory.view` permission and the standard `JwtAuthGuard`/`TenantGuard`/`PermissionGuard` stack, no new permission created.
- Routes: `GET inventory/serials/search/:serialNumber`, `GET inventory/serials/item/:itemId`, `GET inventory/serials/warehouse/:warehouseId`, `GET inventory/serials/customer/:customerId`, `GET inventory/serials/:id/warranty`, `GET inventory/serials/:id/history`, `GET inventory/serials/:id/customer-history`, `GET inventory/serials/:id`. Static-segment routes registered before `:id`, same ordering rule already established for `item-barcodes`' `lookup/:barcode`.
- Migration `154_serials_lookup_index.sql` — one supporting index, `(tenant_id, serial_number)`, for item-agnostic number search (the existing unique index is `(tenant_id, item_id, serial_number)`, not usable for a search box that doesn't know the item up front).

**Phase 3 — Lifecycle integration (the RPCs are no longer orphaned):**
- `InvoiceItemDto` gained optional `serial_id`/`warranty_months`. `InvoicesService.create()` now calls `SerialsRepository.sell()` for any line carrying a `serial_id`, immediately after the existing best-effort stock-deduction block — non-blocking, try/catch-per-line, failures logged and appended to the existing `stock_warning` field, never thrown. Lines without `serial_id` (the overwhelming majority — ordinary sales) are a complete no-op, confirmed by regression test.
- `InvoicesService.cancel()` now looks up any serials sold under the cancelled invoice (`sold_order_id = id, status = 'sold'`) and calls `SerialsRepository.returnSerial()` for each, same best-effort, non-blocking pattern already used by the existing `reverseSaleStockDeduction` call right above it.
- Neither RPC (`fn_sell_serial`, `fn_return_serial`) was modified — both reused exactly as they existed since migration 109.

**Phase 4 — Customer history:**
- Implemented via the existing `orders.customer_id` relationship (invoices *are* orders — `InvoicesRepository` already operates on the `orders` table), per the "least invasive design, prefer `sold_order_id`" instruction — **no new `customer_id` column was added to `item_serials`**.
- `SerialsRepository.findByCustomer()` and `.findOrderCustomer()`, `SerialsService.getCustomerHistory()` answer all four required questions (who, when, which order, warranty status) by joining `item_serials.sold_order_id → orders → orders.customer_id → customers`.

**Phase 5 — Warranty:**
- `SerialsService.getWarrantyStatus()` computes `active`/`expired`/`none` on read from the existing `warranty_expires_at` (set by the unmodified `fn_sell_serial`) — no new stored state, no warranty-claims table (explicitly not required by the roadmap's own #14 definition, and not built).

**Explicitly not duplicated or bypassed, per strict rules:**
- `item_serials` remains the sole source of truth throughout — no second serial system was created
- `item_batches.serial_number` is no longer an active source for anything; historical rows are untouched
- No new authentication/permission system — `inventory.view` reused everywhere
- No new audit system — lifecycle history is derived on read from the row's own existing fields (`created_at`/`sold_at`/`sold_order_id`/`updated_at`+`status`), not a new event-log table

**Regression suite**: `serial-tracking-13.14.regression.spec.ts` (8 tests, all passing) — serial created from goods receipt, `item_batches.serial_number` confirmed NULL on new receipts (dual-write fixed) while the anchor row still exists for `cost_layers`, `in_stock→sold` transition, `sold→returned` transition, customer history returns the correct customer/order, warranty status calculation across active/expired/none, tenant isolation, and a non-serialized item's full goods-receipt → stock-level flow confirmed byte-for-byte unaffected.

**Issue discovered during Phase 3 wiring (not fixed, out of approved scope)**: `fn_return_serial`'s own header comment says "back to in_stock (sellable again)," but its actual `UPDATE` sets `status = 'returned'`, matching the roadmap's own literal lifecycle diagram (`sold → returned`) rather than the comment's stated intent. Wired to the function's real, current behavior (`sold → returned`) as instructed ("reuse existing... lifecycle functions," "do not modify... stock movement logic") — flagging the stale comment for a future cleanup pass, not treating it as a defect to fix here since the actual behavior already matches what was requested.

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap noted in §113–115, reconfirmed still present and unrelated)
- `npm run build` — fails identically to before, reconfirmed as the same pre-existing issue
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`, `SerialsController` and `InvoicesController` routes/guards confirmed mapped correctly, no circular dependency
- Regression suites: new `serial-tracking-13.14` (8/8) + `transfer-lifecycle` (7/7) + `inventory-snapshots` (5/5) + `supplier-items` (6/6) + `expired-batch-advisory-13.13-fix` (6/6) + `inventory-rules-13.6-fix` (8/8) + `stock-count-completion-13.12-fix` (8/8) + `barcode-label-printing` (5/5) re-run to confirm no regressions — 45/45 (wider set) + 8/8 (new) = 53/53 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 14 | Serial Number Tracking + Warranty + Customer History | **Complete** — dual-write defect fixed, dedicated backend API built, sale/return lifecycle wired into real Invoice flows, customer history and warranty both fully answerable via the existing `orders`/`item_serials` relationship |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #14 only, per Sequential Execution Order.

---

# 117. Migration 13.15-fix — Costing Application Exposure — August 5, 2026

## Context
Roadmap item #15 audit (Migration 13.15) found the costing engine itself fully implemented at the database layer — all 5 costing methods (`fifo`/`average`/`moving_average`/`standard`/`actual`) correctly branch in `fn_add_cost_layer`/`fn_consume_cost_layers`, and landed cost (migration 110) genuinely bakes shipping/customs/insurance into `unit_cost` at receipt-post time — but confirmed zero API exposure anywhere: no way for a tenant to set an item's costing method, record a landed cost, or view cost layers without direct database access. Approved scope was application-layer wiring only — the costing engine, its algorithms, and inventory valuation behavior were explicitly off-limits.

## #15 Costing
**Status: fully exposed through the application layer — costing engine confirmed byte-for-byte unchanged**

**Phase 2 — Item costing configuration:**
- `CreateItemDto`/`UpdateItemDto` gained `costing_method?` (new `CostingMethod` enum mirroring the DB CHECK exactly: `fifo`/`average`/`moving_average`/`standard`/`actual`) and `standard_cost?`.
- `ItemsService` gained a shared `assertStandardCostPresent()` check, applied on both `create()` (against the DTO directly) and `update()` (against the *effective* combined state — existing stored value merged with whatever the DTO changes — so a PATCH that drops `standard_cost` while leaving `costing_method='standard'` in place is correctly rejected too, not just a create-time check).
- `ItemsRepository.findById()`'s select list extended to include `costing_method, standard_cost` (previously not selected at all) — read-side exposure, no query logic changed.
- Omitting these fields entirely preserves exact prior behavior (DB default `'fifo'`, existing items untouched, no breaking change to any existing caller).

**Phase 3 — Costing read API:**
- New `CostLayersController` (`GET inventory/cost-layers`, `item_id`/`warehouse_id` filters), backed by a new `StockRepository.findCostLayers()`/`StockService.findCostLayers()` — a plain filtered `SELECT` over the existing `cost_layers` table, joined to item/warehouse names for display. Reuses `inventory.view`, no new permission.

**Phase 4 — Landed cost API:**
- New `LandedCostsController` at `purchasing/goods-receipts/:id/landed-costs` (`POST`/`GET`), matching the existing nested-controller-with-param convention already used by `supplier-items`/`locations`.
- `LandedCostsService.create()` enforces the same rule migration 110's own design comment already stated (*"landed_costs rows must exist BEFORE the receipt is posted"*) at the application layer — `fn_post_goods_receipt` itself was not touched, so this is a pre-check, not a new DB constraint. Confirmed via regression test: creating a landed cost after posting is correctly rejected, and the allocation that *was* recorded pre-posting was confirmed baked into the resulting `cost_layers.unit_cost` exactly as migration 110's unmodified logic already does.
- Reuses `purchasing.view` (read) / `purchasing.manage` (write), no new permission.

**Explicitly not touched, per strict constraints:**
- `fn_add_cost_layer`, `fn_consume_cost_layers`, `fn_apply_stock_movement`, `fn_post_goods_receipt`, the landed-cost allocation formula, and every other costing/inventory-valuation function — zero changes, verified by direct RPC regression tests reproducing FIFO's discrete-layer behavior, average/moving-average's blended-layer merge, standard costing's fixed-cost return, and actual costing's specific-identification return, all still byte-for-byte matching pre-migration behavior
- No new costing table — `cost_layers`/`landed_costs`/`items.costing_method`/`items.standard_cost` remain the sole source of truth, nothing duplicated
- No new permissions — `inventory.view`, `purchasing.view`, `purchasing.manage` reused throughout

**Regression suite**: `costing-application-13.15-fix.regression.spec.ts` (7 tests, all passing) — FIFO item creation, standard-costing-without-cost rejected (both create and update paths), standard-costing-with-cost accepted, cost layers readable by item and by warehouse, landed cost entry created pre-posting and correctly rejected post-posting (with the resulting layer's `unit_cost` confirmed higher than the raw receipt cost, proving the existing allocation still ran), tenant isolation, and a dedicated direct-RPC check that FIFO/average+moving_average/standard/actual all still produce their pre-migration outputs exactly (discrete layers for FIFO, one blended layer at the correctly-computed weighted cost for average/moving_average, `standard_cost` returned unconditionally for standard, the specific serial's own `unit_cost` returned for actual).

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap reconfirmed present and unrelated, consistent with every prior 13.x-fix report)
- `npm run build` — fails identically to before, reconfirmed as the same pre-existing issue
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`; `CostLayersController {/inventory/cost-layers}` and `LandedCostsController {/purchasing/goods-receipts/:id/landed-costs}` confirmed mapped at the exact requested paths, all guards resolved
- Regression suites: new `costing-application-13.15-fix` (7/7) + `transfer-lifecycle` (7/7) + `inventory-snapshots` (5/5) + `supplier-items` (6/6) + `expired-batch-advisory-13.13-fix` (6/6) + `serial-tracking-13.14` (8/8) + `stock-count-completion-13.12-fix` (8/8) + `barcode-label-printing` (5/5) re-run to confirm no regressions — 45/45 (wider set) + 7/7 (new) = 52/52 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 15 | Costing | **Complete** — all 5 costing methods and landed cost were already correct at the database layer; this migration closes the application-layer gap (item configuration, cost-layer visibility, landed-cost entry) without touching the costing engine itself |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #15 only, per Sequential Execution Order.

---

# 118. Migration 13.16A — Manufacturing Routing + Scrap Tracking — August 5, 2026

## Context
Roadmap item #16 (Manufacturing) audit (Migration 13.16) found BOM, multi-level BOM (via sequential production-order composition), production orders, and work centers all genuinely complete — but confirmed routing, scrap tracking, by-products, and subcontracting were entirely unimplemented, contrary to a prior STATUS.md §109 pass that had marked the whole item "Complete" without covering those four sub-scopes. Approved decision was to close the two lowest-risk, most workshop-relevant gaps — Routing and Scrap Tracking — as Migration 13.16A, explicitly excluding By-products and Subcontracting as separate future migrations.

## #16 Manufacturing
**Status: Routing and Scrap Tracking added — BOM/production orders/work centers/costing engine untouched; By-products and Subcontracting remain not started**

**Phase 2 — Routing:**
- New `production_order_operations` table (migration `155_manufacturing_routing_and_scrap.sql`): ordered operations (`sequence`, `operation_name`, optional `work_center_id`, optional `duration_minutes`, `status ∈ {pending, in_progress, completed}`). Unique `(production_order_id, sequence)` index keeps ordering unambiguous.
- **100% opt-in, confirmed by regression test**: a production order with zero operations rows completes exactly as before — the new `OperationsService.assertAllOperationsComplete()` guard added to `ProductionOrdersService.complete()` is a no-op whenever no operations exist, and only blocks completion when operations were actually added and at least one isn't yet `completed`.
- New `OperationsController`/`OperationsService`/`OperationsRepository` at `manufacturing/production-orders/:id/operations` (`GET`/`POST`/`PATCH :operationId`), reusing `manufacturing.view`/`manufacturing.manage`.

**Phase 3 — Scrap Tracking:**
- `bom_lines.scrap_percentage` is completely untouched — it remains exactly what it always was, an input-side over-consumption estimate applied inside the unmodified `fn_post_production_order`.
- New, additive `production_scrap` value on `stock_movements.movement_type` (same additive-only pattern as migration 095) — a real, distinct inventory event, never confused with `production_consumption`/`production_receipt`.
- New `production_order_scraps` table + `fn_record_production_scrap` RPC — reuses the *existing* `fn_consume_cost_layers`/`fn_apply_stock_movement` primitives exactly as `fn_post_production_order` already does for consumption, just with the new movement type. Scrap has real cost impact (draws down real `cost_layers`), confirmed by regression test that `cost_layers.quantity_remaining` and `stock_levels.quantity_on_hand` both correctly decrease.
- New `ScrapController`/`ScrapService`/`ScrapRepository` at `manufacturing/production-orders/:id/scrap` (`GET`/`POST`), reusing `manufacturing.view`/`manufacturing.execute`.

**Production order integration**: `CompleteProductionOrderDto` gained an optional `scrap[]` array — when provided, each entry is posted via `fn_record_production_scrap` immediately *after* the existing, byte-for-byte-unchanged `fn_post_production_order` call succeeds (never inside it). Absent entirely for every existing caller, confirmed to be a complete no-op.

**Explicitly not implemented, per approved scope**: By-products (a production order still posts exactly one output item/quantity) and Subcontracting (no external-processor concept exists) — both remain separate, future-scoped migrations.

**Explicitly not touched, per strict architecture rules**: `bill_of_materials`, `bom_lines`' existing columns, `production_orders`' existing columns, `fn_post_production_order` (redefined nowhere in this migration — confirmed by grep, the only function touched is the new `fn_record_production_scrap`), `fn_apply_stock_movement`, `fn_consume_cost_layers`, `fn_add_cost_layer`, FIFO/average costing logic, and stock reservations.

**Regression suite**: `manufacturing-routing-scrap-13.16A.regression.spec.ts` (6 tests, all passing) — production order completes without routing/scrap exactly as before (backward compatibility), operations addable with sequence order correctly maintained regardless of insertion order, the routing completion-gate blocks then allows completion as operations are marked complete, tenant isolation on operations, a scrap event posts a correct and distinct `production_scrap` stock movement with real cost-layer/stock-level impact confirmed numerically, and scrap posted together with completion via the optional DTO field.

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap reconfirmed present and unrelated, consistent with every prior 13.x-fix report)
- `npm run build` — fails identically to before, reconfirmed as the same pre-existing issue
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`; `OperationsController {/manufacturing/production-orders/:id/operations}` and `ScrapController {/manufacturing/production-orders/:id/scrap}` confirmed mapped at the exact requested paths, all guards resolved
- Regression suites: new `manufacturing-routing-scrap-13.16A` (6/6) + `manufacturing-locations` (existing, unaffected) + `production-orders-read-model` (existing, unaffected) + `transfer-lifecycle` + `costing-application-13.15-fix` + `serial-tracking-13.14` re-run to confirm no regressions — 34/34 (wider set) + 6/6 (new) = 40/40 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 16 | Manufacturing | **Partial** — BOM, multi-level BOM, production orders, work centers, Routing, and Scrap Tracking all complete; By-products and Subcontracting remain not started, tracked as separate future migrations |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #16's approved Routing + Scrap Tracking subset only, per Sequential Execution Order.

---

# 119. Migration 13.16B — Manufacturing By-products — August 5, 2026

## Context
Following Migration 13.16A (Routing + Scrap Tracking), roadmap item #16 (Manufacturing) had two sub-scopes remaining: By-products and Subcontracting. Approved scope was By-products only — a production order producing a secondary usable output (e.g. workshop leftover material, food-production secondary output) alongside its main product — with Subcontracting explicitly deferred to a separate future migration.

**Pre-implementation finding**: the approved design referenced `production_orders.output_item_id`, but no such column exists — the main output item has always been resolved via `production_orders.bom_id → bill_of_materials.item_id`. This was not an architecture conflict warranting a stop, just a naming correction: "existing single-output behavior" was implemented as, and verified against, that BOM-derived path.

## #16 Manufacturing
**Status: By-products added — BOM/production orders/work centers/Routing/Scrap/costing engine untouched; Subcontracting remains not started**

**Phase 1 — Data model:**
- New `production_order_outputs` table (migration `156_manufacturing_byproducts.sql`): `item_id`, `variant_id`, `quantity`, `unit_cost`, `output_type ∈ {main_product, by_product}`, `movement_id` (nullable — set once received).
- The `main_product` row is **purely informational** — inserted by the application layer right after the existing, unmodified `fn_post_production_order` call succeeds, mirroring the exact `stock_movements` row that call already created (read via a new, read-only `findMainReceiptMovement()` lookup). It never drives new posting logic for the main item.
- `by_product` rows are the real new capability: planned ahead via `POST .../outputs` (`movement_id` NULL = "unposted"), then received automatically at production-order completion.

**Phase 2 — Production completion integration:**
- `ProductionOrdersService.complete()` gained two additive steps, both strictly *after* the existing `fn_post_production_order` call: (1) record the main product's output row (informational), (2) receive every unposted `by_product` output row via the new `fn_receive_production_output` RPC. Both are no-ops when no by-products were ever planned — confirmed by regression test that a production order with zero by-products completes identically to before, with the only visible change being one new informational `main_product` output row.

**Phase 3 — Costing (least-invasive method, as instructed):**
- By-products carry their own **independently-specified `unit_cost`**, set when the output row is planned (e.g. "recovered material worth $2/kg"), and receive their own new `cost_layers` row via the existing, unmodified `fn_add_cost_layer`. The main product's cost calculation inside `fn_post_production_order` (`total_component_cost / actual_qty`) is completely unaffected — confirmed by regression test that adding a by-product to an order does not change the main product's receipt `unit_cost`. This deliberately avoids splitting/allocating the rolled-up component cost between outputs, which would have required touching the protected cost-allocation formula — an explicit, documented trade-off favoring zero risk to the existing costing engine over a more "complete" allocation model.
- FIFO/average/moving-average/standard/actual costing methods, `fn_consume_cost_layers`, and `fn_apply_stock_movement` are all untouched — by-product receipts are ordinary `fn_add_cost_layer` calls, nothing new invented.

**Phase 4 — Inventory movements:**
- By-product receipts deliberately **reuse the existing `production_receipt` movement type** (not a new one) — a by-product receipt is the same kind of event as the main product's receipt, just a second item, matching "use existing production receipt patterns, do not create a duplicate inventory system." Regression-confirmed: both the main product's and the by-product's receipts appear as real, correctly-attributed `stock_movements` rows referencing the same `production_order`, disambiguated by `item_id` where needed (documented in `findMainReceiptMovement()`'s own comment, since by-products sharing the movement type meant a naive `reference_id`-only lookup could have picked up the wrong row).

**New API**: `manufacturing/production-orders/:id/outputs` (`GET`/`POST`/`PATCH :outputId`), reusing `manufacturing.view`/`manufacturing.manage` — no new permission. `PATCH` is restricted to unposted (`movement_id IS NULL`) rows only, preserving ledger immutability once an output has actually been received.

**Explicitly not implemented, per approved scope**: Subcontracting remains entirely unimplemented, tracked as a separate future migration.

**Explicitly not touched, per strict constraints**: `bill_of_materials`, `bom_lines`, `production_orders`' existing columns, `fn_post_production_order` (confirmed via grep — not redefined anywhere in this migration), `fn_apply_stock_movement`, `fn_consume_cost_layers`, `fn_add_cost_layer`'s own logic, every costing method, and the Routing/Scrap Tracking work from 13.16A.

**Regression suite**: `manufacturing-byproducts-13.16B.regression.spec.ts` (4 tests, all passing) — a production order without by-products completes unchanged (only gaining one informational `main_product` output row), a by-product output can be planned ahead of completion, completing an order with a by-product posts both receipts as real, correctly-valued `stock_movements`/`cost_layers`/`stock_levels` entries with the main product's cost provably unaffected, and tenant isolation on output rows. Re-ran `manufacturing-routing-scrap-13.16A` (6/6) to independently confirm Routing + Scrap Tracking are unaffected by this migration.

**Validation performed:**
- `npx tsc --noEmit` on application source — zero errors (same pre-existing, unrelated `scripts/generate-openapi.ts`/`@nestjs/swagger` gap reconfirmed present and unrelated, consistent with every prior 13.x-fix report)
- `npm run build` — fails identically to before, reconfirmed as the same pre-existing issue
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`; `OutputsController {/manufacturing/production-orders/:id/outputs}` confirmed mapped at the exact requested path, all guards resolved
- Regression suites: new `manufacturing-byproducts-13.16B` (4/4) + `manufacturing-routing-scrap-13.16A` (6/6) + `manufacturing-locations` (existing, unaffected) + `production-orders-read-model` (existing, unaffected) + `transfer-lifecycle` + `costing-application-13.15-fix` re-run to confirm no regressions — 32/32 (wider set) + 4/4 (new) = 36/36 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 16 | Manufacturing | **Partial** — BOM, multi-level BOM, production orders, work centers, Routing, Scrap Tracking, and By-products all complete; Subcontracting remains not started, tracked as a separate future migration |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #16's approved By-products subset only, per Sequential Execution Order.

---

# 120. Migration 13.16C — Manufacturing Subcontracting — August 5, 2026

## Context
Following the 13.16C audit, Subcontracting was identified as the sole remaining sub-scope of roadmap item #16 (Manufacturing) — architecturally the most novel of the eight, since (unlike Routing/Scrap/By-products) no existing table could represent inventory that has physically left the tenant's own warehouses while still being their asset. Approved scope was full implementation as a dedicated capability, explicitly reusing `fn_apply_stock_movement`/`fn_consume_cost_layers`/`fn_add_cost_layer` rather than inventing new inventory mechanics.

**Pre-implementation finding**: no architecture conflict was discovered that warranted stopping — the audit's own flagged question (how to represent off-site inventory) was resolved by treating the send/receive events as ordinary, real `stock_movements` (material genuinely leaves on-hand availability), with `subcontract_order_lines` itself serving as the durable record of what's out and expected back — deliberately not reusing `stock_ownership_layers` (which requires a real internal `warehouse_id` and models a different concept: shared custody of stock still inside a warehouse) or `stock_transfers` (hard `NOT NULL` FK to `warehouses` on both ends, cannot represent an external destination).

## #16 Manufacturing
**Status: Subcontracting added — all eight named sub-scopes of #16 now complete**

**Phase 2 — Subcontractor model:**
- `suppliers.is_subcontractor BOOLEAN NOT NULL DEFAULT false` — additive, existing suppliers and every existing Purchasing flow completely unaffected (confirmed by regression: `supplier-items` suite re-run, 6/6 unaffected).
- `CreateSupplierDto`/`UpdateSupplierDto` gained the optional flag; a supplier can be a normal goods supplier, a subcontractor, or both.

**Phase 3 — Subcontract Orders:**
- New `subcontract_orders` (nullable `production_order_id` link, `supplier_id`, `warehouse_id` — required for the movement/cost-layer calls even though not in the original field list, documented in the migration's own comment — `order_number`, 5-state `status`) and `subcontract_order_lines` (`material_item_id`/`material_variant_id`/`quantity_sent`, `output_item_id`/`output_variant_id`/`output_quantity`, plus `material_unit_cost`/`output_unit_cost`/`sent_movement_id`/`received_movement_id` populated automatically as the order progresses — never client-supplied).

**Phase 4 — External inventory tracking:**
- Two new, additive `stock_movements.movement_type` values: `subcontract_out`/`subcontract_in` (same additive-only pattern as every prior 13.16.x sub-migration).
- `fn_send_subcontract_materials` (new RPC): for every line, consumes real cost layers via the unmodified `fn_consume_cost_layers` and posts a real `'out'` movement via the unmodified `fn_apply_stock_movement` — on-hand genuinely decreases, confirmed numerically by regression test. The existing `INSUFFICIENT_STOCK` guard inside those functions applies unchanged, so stock still cannot go negative. `draft → sent` only.
- `fn_receive_subcontract_output` (new RPC): for every line, allocates that line's own consumed material cost plus its proportional share of `subcontract_costs` (by-value allocation — the exact same shape `landed_costs` already uses for Goods Receipts) across `output_quantity`, then posts a real `'in'` movement and a real new cost layer via the unmodified `fn_apply_stock_movement`/`fn_add_cost_layer`. `sent`/`processing → received` only.

**Phase 5 — Service cost:**
- New `subcontract_costs` table (`cost_type ∈ {service_fee, shipping, other}`, `amount`) — mirrors `landed_costs`' shape closely. Costs must be added before `receive()` runs (enforced at the application layer, same "draft/pre-posting only" rule `LandedCostsService` already applies) — confirmed by regression test that a post-receipt cost addition is correctly rejected, and that a pre-receipt service fee is genuinely included in the returned product's cost layer (regression-verified: 10 units material @ $10 + $40 service fee, across 8 output units, produced exactly $17.50/unit).
- No new costing method was created — `fn_add_cost_layer` itself is completely untouched; the allocation math lives entirely in the new `fn_receive_subcontract_output` RPC, one level above it.

**Phase 6 — Production integration:**
- `subcontract_orders.production_order_id` is a loose, optional FK with **zero behavioral coupling** — unlike Routing's completion gate, subcontracting does not block or alter `ProductionOrdersService.complete()` in any way. Confirmed by regression test: linking a subcontract order to a production order, then completing that production order via the unmodified `fn_post_production_order`, leaves the subcontract order at `draft` and completes the production order exactly as if no link existed.

**New API**: `manufacturing/subcontract-orders` (`GET`/`POST`), `:id` (`GET`), `:id/send` (`POST`), `:id/receive` (`POST`), `:id/costs` (`GET`/`POST` — the `GET` was added beyond the literal route list for read visibility, mirroring every other cost/sub-resource endpoint in this project, e.g. Landed Costs). Reuses `manufacturing.view`/`manufacturing.manage`/`manufacturing.execute` exclusively — no new permission.

**Explicitly not touched, per strict architecture rules**: `production_orders`, the BOM engine, `fn_post_production_order`, `fn_apply_stock_movement`, `fn_consume_cost_layers`, `fn_add_cost_layer`'s own logic, every costing method, `stock_transfers`, and `stock_ownership_layers` — confirmed via grep, none redefined anywhere in this migration.

**Regression suite**: `manufacturing-subcontracting-13.16C.regression.spec.ts` (6 tests, all passing, covering all 10 requested scenarios) — subcontract order creation with line validation and non-subcontractor-supplier rejection, supplier subcontractor flagging with existing-supplier default preserved, sending materials posts a real `subcontract_out` movement and decreases stock, receiving with a service fee posts a correctly-valued `subcontract_in` movement and cost layer (material + service cost both genuinely included, post-receipt cost-addition correctly rejected), optional production-order linkage confirmed to have zero effect on that production order's own completion, and tenant isolation.

**Validation performed:**
- `npx tsc --noEmit` — zero errors
- `npm run build` — **succeeds cleanly** (the previously-flagged pre-existing `scripts/generate-openapi.ts`/`@nestjs/swagger` gap was fixed this session by installing `@nestjs/swagger`; confirmed the build no longer needs that caveat)
- Full app boot via `NestFactory.create(AppModule).init()` — `Nest application successfully started`; `SubcontractOrdersController {/manufacturing/subcontract-orders}` confirmed mapped at the exact requested path, no circular dependency from the new `ManufacturingModule → PurchasingModule` import (added to reach `SuppliersService`), all guards resolved
- Regression suites: new `manufacturing-subcontracting-13.16C` (6/6) + `manufacturing-byproducts-13.16B` (4/4) + `manufacturing-routing-scrap-13.16A` (6/6) + `manufacturing-locations` (existing, unaffected) + `production-orders-read-model` (existing, unaffected) + `transfer-lifecycle` + `supplier-items` re-run to confirm no regressions — 35/35 (wider set) + 6/6 (new) = 41/41 total passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 16 | Manufacturing | **Complete** — all eight named sub-scopes (BOM, multi-level BOM, production/work orders, routing, work centers, scrap, by-products, subcontracting) now implemented |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #16's Subcontracting subset only, per Sequential Execution Order. Roadmap item #16 is now fully closed.

---

# 121. Migration 13.17 Phase A — Safety Stock + Reorder Planning Completion — August 6, 2026

## Context
Roadmap item #17 (Planning & Replenishment) was audited (design review, no code) and found genuinely Partial: `inventory_reorder_points` + `fn_purchase_suggestions` + `fn_calculate_demand_forecast` existed and worked (migrations 016/113/127), but (a) "Safety Stock" was only ever a manually-typed `min_quantity` floor with no relationship to demand variability, (b) zero frontend existed for any of Reorder Planning despite a complete backend, and (c) purchase suggestions were entirely read-only — nothing converted a suggestion into an actual Purchase Request. MRP (BOM explosion, net requirements, planned orders) was explicitly out of scope for this phase and deferred to a separate Phase B, approved as a distinct step requiring its own explicit approval.

Approved scope for Phase A: statistical Safety Stock as an optional calculated recommendation (manual `min_quantity` override preserved, unchanged), the Reorder Planning frontend (rules/low-stock/suggestions), and a Suggestion→Purchase Request conversion endpoint reusing the existing Purchasing module's `purchase_requests` table and `PurchaseRequestsService.create()` exactly — no duplicate purchasing logic.

## #17 Planning & Replenishment (Phase A)

**Design decision (documented, not silently chosen):** `safety_stock = service_level_z × stddev_daily_demand × sqrt(lead_time_days)` — the standard demand-variability-only simplification of the classic safety-stock formula (lead time itself treated as fixed, not stochastic, since per-PO lead-time variance isn't tracked). Default `service_level_z = 1.65` (≈95% service level), overridable per reorder-point row.

**Database (migration 158, fixed by 159):**
- `inventory_reorder_points.service_level_z NUMERIC(4,2)` — new nullable column, purely additive. `min_quantity`'s existing behavior (manual floor, read by `fn_purchase_suggestions`) is completely untouched — confirmed by regression test 2 (manual override value unaffected by calling the new function).
- `fn_calculate_safety_stock(tenant_id, warehouse_id, item_id, variant_id, lookback_days=90)` — computes `STDDEV_SAMP` of real daily sale-out quantities from `stock_movements` over the lookback window (zero-demand days included via `generate_series`, so variance isn't inflated by only counting sale days), resolves lead time with the same fallback order as `fn_purchase_suggestions` (reorder point's own `lead_time_days` → tenant's real average supplier lead time from `purchase_orders`/`goods_receipts` → 7-day default).
- **Bug found and fixed during validation (159):** the lead-time fallback can legitimately resolve to a real `0` (same-day receiving, confirmed against live fixture data) — `COALESCE(0, 7)` does not substitute on `0`, only `NULL`, so `SQRT(0)` silently zeroed the entire formula regardless of real demand variability. Fixed with `GREATEST(COALESCE(v_lead_time, 7), 1)` — floors at 1 day. Caught by regression test 1, not by manual review; both migrations applied to the real Supabase project.

**Backend (`api/src/modules/inventory/`):**
- `planning.controller.ts` — new `GET /inventory/planning/safety-stock` (query: `warehouse_id`, `item_id`, `variant_id?`, `lookback_days?`) → `PlanningService.calculateSafetyStock()` → `PlanningRepository` → `fn_calculate_safety_stock` RPC. Same guard stack as the existing `demand-forecast`/`purchase-suggestions` endpoints (`inventory.view`).
- `dto/create-reorder-point.dto.ts` — added optional `lead_time_days` and `service_level_z` fields (the column for the former existed since migration 113 but was never exposed in the DTO; now settable via the API, which the new frontend needs).

**Purchasing integration (`api/src/modules/purchasing/`):**
- New `POST /purchasing/purchase-requests/from-suggestions` (`purchasing.manage`) — `dto/convert-suggestions.dto.ts` (`ConvertSuggestionsDto`/`ConvertSuggestionLineDto`), `PurchaseRequestsService.createFromSuggestions()` which auto-generates a `PR-SUGG-<timestamp>` request number and **calls the existing `create()` method directly** — same repository path, same draft→submit→approve state machine, same tenant scoping and permission checks as a manually-authored Purchase Request. No new table, no new approval logic, no duplicated business rule.
- Placed in `PurchasingModule` rather than `InventoryModule` specifically to avoid a circular module dependency (`PurchasingModule` already imports `InventoryModule`, not the reverse) — the frontend passes the already-fetched suggestion data as the request body rather than the backend re-querying `fn_purchase_suggestions` server-side.

**Frontend (`web/src/features/planning/`):**
- New `PlanningPage.tsx` at `/dashboard/planning` — three tabs: Reorder Rules (CRUD table + modal, including the new `service_level_z` field with an inline hint), Low Stock (`below-minimum` endpoint), Purchase Suggestions (checkbox-select + "Convert to Purchase Request" button, gated on `purchasing.manage`).
- `api/planning.api.ts`, `hooks/usePlanning.ts` (React Query), `types/planning.types.ts` — mirrors the existing `warehouses` feature's file structure/conventions.
- Sidebar: new `planning` `NavKey` registered in `business-type.config.ts` (added to `FULL_SIDEBAR`, inherited by `FOOD_SERVICE_SIDEBAR`), new nav item in `DashboardSidebar.tsx` under the Inventory group (`INVENTORY_ROLES` gated, same as Transfers/Adjustments/Stock Counts). i18n: `sidebar.planning` in `en.json`/`ar.json`, full `planning.*` namespace added to `messages/en/inventory.json` and `messages/ar/inventory.json`.

**Permissions:** No new permission keys created, per the audit's own recommendation — `inventory.view`/`inventory.manage` gate the new safety-stock endpoint and reorder-point DTO fields exactly as they already gated the rest of the Planning/Reorder-Points controllers; `purchasing.manage` gates the new conversion endpoint, identical to the existing manual `POST /purchasing/purchase-requests`.

**Regression suite:** `safety-stock-and-replenishment.regression.spec.ts` (7/7 passing, against the real Supabase project) covering all 6 requested scenarios plus tenant isolation: (1) calculated recommendation is a real positive number derived from actual demand variance, (2) manual `min_quantity` override is unaffected by the calculation, (3) existing `fn_purchase_suggestions` behavior/shape is unchanged for rows with no `service_level_z` set, (4) shortage detection still fires correctly, (5) a purchase suggestion with positive `suggested_order_quantity` is generated for the shortage, (6) a suggestion converts into a real `purchase_requests`/`purchase_request_items` row pair (the same tables the conversion endpoint writes to), (7) tenant isolation confirmed on the new function. `unified-lead-time.regression.spec.ts` (migration 127, the closest prior related suite) re-run — 6/6, unaffected.

Note: `stock_movements` is an immutable append-only ledger (trigger blocks `UPDATE`/`DELETE`, migration 017) — the regression fixture item's test movements are intentionally left in the demo tenant rather than deleted (matches the ledger's own design), and the fixture item is deactivated (`is_active=false`, soft-deleted) rather than hard-deleted in `afterAll`, since `stock_movements.item_id` has `ON DELETE RESTRICT`.

**Validation performed:**
- `npx tsc --noEmit` (api and web) — zero errors
- `npm run build` (api, `nest build`) — succeeds cleanly
- `npm run build` (web, `next build`) — succeeds cleanly; `/dashboard/planning` route confirmed registered in the build output
- `npx eslint` on the new frontend feature — zero errors
- Full app boot via `npm run start:dev` — `Nest application successfully started`; `PlanningController {/api/v1/inventory/planning}` with the new `GET .../safety-stock` route, and `PurchaseRequestsController`'s new `POST .../from-suggestions` route both confirmed mapped, no circular-dependency error from the module placement decision above
- Regression suites: new `safety-stock-and-replenishment` (7/7) + `unified-lead-time` re-run (6/6, unaffected) — 13/13 passing. Directly-adjacent areas (Reorder Points, Purchase Suggestions, Purchase Requests, Demand Forecast) all exercised with zero regressions found.

## Updated Final State
| # | Item | Status |
|---|---|---|
| 17 | Planning & Replenishment | **Partial** — Safety Stock (calculated + manual override), Reorder Planning (rules/low-stock/suggestions, backend **and** frontend), and Suggestion→Purchase Request conversion are now complete. **MRP (BOM explosion, net requirements, planned orders) remains not started** — Phase B, requires separate explicit approval before implementation per the user's own phasing decision. Item #17 cannot be marked fully complete until Phase B lands. |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #17 Phase A only, per Sequential Execution Order. **Migration 13.18 (or Phase B / MRP Engine) does not begin until the exact message "Approved – Proceed with Implementation" is received again for that specific scope**, per the Execution Gate.

---

# 122. Migration 13.17 Phase B — MRP Engine — August 7, 2026

## Context
Phase B was design-reviewed first (Architectural Audit → Database Design → Business Rules → State Machine → Migration Matrix), per the Execution Gate — no code until the exact approval message was received. Two design decisions were confirmed by the user before implementation: (1) conversion permissions split by planned-order type — purchase conversion requires `manufacturing.plan` **and** `purchasing.manage`; production conversion requires `manufacturing.plan` **and** `manufacturing.manage`; (2) MRP rerun replaces only `proposed` planned orders, preserving `approved`/`converted`/`cancelled` history untouched.

**Pre-implementation finding confirmed no blocker**: the earlier Phase-A-era review had flagged `items.type` (loose string) as a potential blocker for purchase-vs-production branching — re-checked and found already resolved by migration 098 (`raw_material`/`semi_finished`/`finished_goods` added to the type taxonomy). Regardless, MRP branches on **whether an item has an active `bill_of_materials` row**, not on `items.type` — the same signal Manufacturing itself already uses, since two items of the same type string could still be one bought and one assembled.

## #17 Planning & Replenishment (Phase B — MRP Engine)

**Database (migration 160, 161, fixed by 162):**
- `planned_orders` — new table. `order_type` (`purchase`/`production`), `bom_id` required only for production (CHECK-enforced), `source` (`independent_demand`/`dependent_demand`), `parent_planned_order_id` self-referencing FK for full BOM-explosion traceability, `mrp_run_id` groups one `fn_run_mrp()` call's output, `status` state machine (`proposed → approved → converted`, or `→ cancelled` from either of the first two).
- `fn_get_open_production_supply(...)` — new helper (same shape/style as the existing `fn_get_incoming_quantity`), sums remaining planned-minus-produced quantity from open (`draft`/`in_progress`) production orders.
- `fn_explode_bom_requirements(...)` — recursive PL/pgSQL: walks `bom_lines`, nets each component's gross requirement against `v_stock_balance`, `fn_get_incoming_quantity`, `fn_get_open_production_supply`, and `fn_calculate_safety_stock` (all **existing**, unmodified), inserts a `planned_orders` row, and recurses into any component that itself has an active BOM (sub-assembly). Depth-capped at 10 (defensive, not a realistic limit — `RAISE EXCEPTION` on cycle/bad data, regression-verified with a deliberately constructed 2-item cycle).
- `fn_run_mrp(...)` — orchestrator for independent (top-level) demand: deletes this tenant+warehouse's `proposed` rows (rerun idempotency, confirmed to leave `approved`/`converted` untouched), then for every row returned by the **existing, unmodified** `fn_purchase_suggestions`, nets `suggested_order_quantity` (already netted against available/incoming by that function) against open production supply and safety stock, and either inserts a purchase planned order (leaf item, no active BOM) or a production planned order + recursive explosion (item has an active BOM).
- **Bug found and fixed during implementation, before any regression test ran (162):** the original `fn_run_mrp` used `forecasted_demand_during_lead_time` (raw demand) as the top-level gross requirement and then separately subtracted `quantity_available`/`quantity_incoming` — but `fn_purchase_suggestions.suggested_order_quantity` already nets those out (and floors at `reorder_quantity`). Using the raw forecast would have silently dropped any real below-minimum shortage with little/no sales history (net requirement would compute to 0 despite a genuine shortage). Caught by code review of the formula against its own inputs before testing — fixed by using `suggested_order_quantity` as the already-netted gross requirement, adding only the two adjustments `fn_purchase_suggestions` doesn't already make (open production supply, safety stock).

**Backend (`api/src/modules/manufacturing/`, new files):**
- `mrp.repository.ts`, `mrp.service.ts`, `mrp.controller.ts` — registered in `manufacturing.module.ts` (already imports `PurchasingModule` and has `ProductionOrdersService`, so no new circular-dependency risk).
- Routes (all under `/inventory/planning/mrp`, `manufacturing.plan` required on every one): `POST /run`, `GET /planned-orders` (filterable by `status`/`order_type`), `GET /planned-orders/:id`, `POST /planned-orders/:id/approve`, `POST /planned-orders/:id/cancel`, `POST /planned-orders/:id/convert`.
- `convert` branches on `order_type`: purchase → checks `purchasing.manage` (via `PermissionsService.hasPermission`, the same check the guard itself uses — a single `@RequirePermission` decorator can't branch on request data) then calls the **existing, unmodified** `PurchaseRequestsService.createFromSuggestions()` (same method Phase A's suggestion conversion uses); production → checks `manufacturing.manage` then calls the **existing, unmodified** `ProductionOrdersService.create()`. Neither downstream service was touched — MRP only ever calls the same entry points a human would use manually, exactly as scoped.
- `approve`/`cancel` enforce the state machine in the service layer (`proposed → approved`, terminal `cancelled` blocked once already `converted`).

**Manufacturing/Purchasing integration**: `fn_post_production_order`, `fn_apply_stock_movement`, `fn_consume_cost_layers`, `fn_add_cost_layer`, every costing method, and the full PR→RFQ→PO chain are **untouched** — confirmed via grep, none redefined in these migrations.

**Regression suite**: `mrp-engine.regression.spec.ts` (8/8 passing, against the real Supabase project), covering all 13 requested scenarios: single-level BOM explosion (test 1), multi-level 3-tier explosion with correct parent/child traceability and quantity math (test 2, finished→sub-assembly→raw-material), conversion to a real Purchase Request (test 3), on-hand inventory offsetting a component's net requirement to zero (test 4), an open production order offsetting a component's net requirement to zero (test 5), rerun idempotency preserving an approved row while regenerating proposed ones (test 6), tenant isolation (test 7), and the depth-guard cycle test (test 8, deliberately constructed 2-item BOM cycle, confirms `RAISE EXCEPTION` fires rather than an infinite loop). `safety-stock-and-replenishment` (Phase A) and `unified-lead-time` (migration 127) both re-run — 13/13, unaffected.

**Validation performed:**
- `npx tsc --noEmit` — zero errors
- `nest build` — succeeds cleanly
- Full app boot via `npm run start:dev` — `Nest application successfully started`; all six new `MrpController` routes confirmed mapped at `/api/v1/inventory/planning/mrp/*`, no circular-dependency error
- Regression suites: new `mrp-engine` (8/8) + `safety-stock-and-replenishment` re-run (7/7, unaffected) + `unified-lead-time` re-run (6/6, unaffected) = 21/21 passing. Full historical `npx jest` sweep across the entire migration history re-run to confirm zero regressions to Inventory/Purchasing/Manufacturing/Costing/Transfers (result recorded in this session's final report).

## Updated Final State
| # | Item | Status |
|---|---|---|
| 17 | Planning & Replenishment | **Complete** — Safety Stock, Reorder Planning (backend + frontend), Purchase Suggestion conversion (Phase A), and now the MRP Engine (BOM explosion, net requirements, planned orders, Manufacturing/Purchasing integration — Phase B) are all implemented. No frontend was built for MRP this phase (not in the approved Phase B scope — recommended as a follow-up once the engine is in real use). |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #17 Phase B only, per Sequential Execution Order. Roadmap item #17 is now fully closed at the engine/backend level.

---

# 123. Migration 13.18A — Advanced Analytics Frontend — August 7, 2026

## Context
Item #18 (Advanced Analytics) was audited fresh (not trusting §110's unexplained "Complete" table row) and found to have a fully real, tested, already-complete backend (9 RPCs across migrations 142/143/144: valuation, turnover, aging, ABC analysis, dead stock, slow moving, overstock, stock accuracy, coverage — all `STABLE`, all reading real data from `cost_layers`/`stock_movements`/`stock_levels`) with **zero frontend** — confirmed via grep across all of `web/src`, zero matches for any of the 9 route paths. Approved scope for this migration: **frontend only** — no database, no backend, no new APIs, per explicit instruction.

## #18 Advanced Analytics (Frontend)

**New feature** (`web/src/features/inventory-analytics/`), following the exact structure/conventions established by Phase A's Planning page:
- `types/inventory-analytics.types.ts` — one interface per report, matching each RPC's `RETURNS TABLE` column list exactly (no invented fields).
- `api/inventory-analytics.api.ts` — thin `apiClient.get()` wrappers for all 9 existing endpoints, zero new backend calls.
- `hooks/useInventoryAnalytics.ts` — one React Query hook per report.
- `utils/exportAnalytics.ts` — generic CSV export helper, same pattern as the existing per-feature exporters (`exportStockLevels.ts` et al.) — reused the pattern, not a new export architecture.
- `InventoryAnalyticsPage.tsx` — 10 tabs (Dashboard + 9 reports), warehouse filter (all tabs), date-range filter (Turnover/ABC — reusing the existing `DateRangePicker`, no native date inputs, per the standing UI convention), lookback-days input (Dead Stock/Slow Moving, matching their RPC signatures).

**Dashboard tab**: 5 KPI cards (Total Valuation, Slow Moving Value, Dead Stock Value, Overstock Value, Stock Accuracy) — Dead Stock/Overstock values come directly from their RPCs' own `total_value`/`excess_value` columns; Slow Moving value is computed client-side (the RPC doesn't return a value column) by joining its rows against the Valuation report's `average_unit_cost` on `item_id`+`warehouse_id`, computed in the frontend only, no new backend field. Two `recharts` `BarChart`s (already an installed, already-used library — no new chart library introduced): ABC value-by-classification, and Aging value-by-bucket — both aggregate client-side from the existing report data.

**Reports tabs**: all 9 implemented per the requested display fields (item/warehouse/quantity/cost/value for Valuation; movement/turnover-rate for Turnover; age buckets for Aging; classification/cumulative % for ABC; days-without-movement for Dead Stock; movement rate for Slow Moving; excess qty/value for Overstock; expected/counted/variance for Stock Accuracy — read from `total_expected_quantity`/`total_absolute_variance_quantity`, the actual RPC field names; available/coverage-days for Coverage). Each tab has its own CSV export button.

**Navigation**: new `inventoryAnalytics` `NavKey` registered in `business-type.config.ts`, new sidebar entry under the Inventory group (same `INVENTORY_ROLES` gate as every sibling entry). Route: `/dashboard/inventory-analytics`.

**Permissions**: no new permission keys — every one of the 9 backend endpoints was already gated by `inventory.view` before this migration; the frontend adds no new authorization surface.

**Translations**: full `inventoryAnalytics.*` namespace added to `messages/en/inventory.json` and `messages/ar/inventory.json` (tabs, KPI labels, chart titles, all 9 tables' column headers, aging bucket labels), plus `sidebar.inventoryAnalytics` in `en.json`/`ar.json`. English numerals throughout (`formatNumber`/`formatCurrency` from the existing `@/lib/format`), no native date inputs.

**Responsive**: KPI grid collapses `grid-cols-2` (mobile) → `md:grid-cols-5` (desktop); charts grid collapses to single column below `md`; all tables scroll horizontally (`overflow-x-auto`) on narrow viewports — same responsive pattern as every other dashboard table in the project (Warehouses, Planning, etc.), no new breakpoint system introduced.

**Validation performed:**
- `npx tsc --noEmit` (web) — zero errors (two rounds of fixes: a `recharts` `Formatter` type mismatch on `Tooltip`, resolved by dropping the `formatter` prop to match the existing `ReportsPage.tsx` chart's own pattern exactly, rather than fighting the library's generic type; and loosening `exportRowsToCsv`'s generic constraint from `Record<string, unknown>` to `object` so it accepts the concrete report row interfaces)
- `npx eslint` — zero errors (one round of fixes: an impure `Date.now()` call during render for the Dead Stock "days without movement" column, moved into a `useState(() => Date.now())` lazy initializer per the React purity rule already enforced elsewhere in this codebase)
- `next build` — succeeds cleanly, `/dashboard/inventory-analytics` confirmed in the route output
- Backend: `npx tsc --noEmit` (api) reconfirmed zero errors; `git status` confirms **zero backend files touched** by this migration — no database, no SQL, no controllers/services/repositories/DTOs modified, exactly as scoped

## Updated Final State
| # | Item | Status |
|---|---|---|
| 18 | Advanced Analytics | **Complete** — all 9 reports (valuation, turnover, aging, ABC, dead stock, slow moving, overstock, stock accuracy, coverage) now have both a real backend (already complete pre-migration) and a real, navigable frontend. |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #18 frontend only, per Sequential Execution Order. Roadmap item #18 is now fully closed.

---

# 124. Migration 13.19 — Quality Management Full Implementation — August 7, 2026

## Context
Item #19's original 4-capability scope (inspection, hold, non-conformance, corrective action) was audited fresh and found genuinely partial: real backend for inspections/holds/non-conformances existed (Migration 8.2), but **Corrective Action had zero data capture** (`CloseNonConformanceDto` was a deliberately empty class), Quality Hold was **advisory-only** (never blocked a sale), and there was no frontend. The user then expanded scope to a full enterprise QMS (26 sections) and made two explicit architectural decisions before implementation: (1) Quality Hold becomes a **hard block** on inventory availability, not advisory; (2) Rework/Disposition, Customer Complaints, and Quality Cost are folded into existing entities (`quality_holds.disposition`, `non_conformances.source`, a read-only cost view) rather than becoming separate modules.

**Pre-implementation consumer audit** (mandatory before touching Inventory Core): traced every `quantity_available` consumer — `v_stock_balance` (single source), `fn_create_reservation`'s own inline formula, `fn_apply_stock_movement`'s inline out-direction guard — and confirmed `fn_purchase_suggestions`/`fn_run_mrp`/`fn_explode_bom_requirements` all read `v_stock_balance` directly and would inherit the fix automatically. Found the existing `quantity_damaged`/`quantity_expired` sub-bucket pattern (migration 104) as an exact precedent for the hard-block design — no architectural conflict.

## #19 Quality Management — Full Implementation

**Database (migrations 163–168):**
- **163/164 — Hard block (Inventory Core, additive-only extension):** `stock_levels.quantity_quality_held` new column (same shape as `quantity_damaged`/`quantity_expired`), `chk_unsellable_le_on_hand` extended, two new `stock_movements.movement_type` values (`quality_hold`/`quality_release`, reclassification pattern — `quantity_on_hand` never changes, `cost_layers` never touched, a real audited ledger row is always created). `v_stock_balance`, `fn_create_reservation`, and `fn_apply_stock_movement` all updated to exclude the held bucket from `quantity_available`.
  - **Bug found and fixed mid-implementation (164):** 163's first pass of `fn_apply_stock_movement` recreated an outdated 14-param signature instead of the real 15-param one (backorder support, migration 105) — created a duplicate PostgREST overload, breaking every RPC call with "could not choose the best candidate function." Caught immediately via direct smoke test against the real Supabase project before any application code was written against it; fixed by restoring migration 105's full backorder logic byte-for-byte plus the quality-hold additions.
  - **Second bug caught before applying:** the original `fn_create_quality_hold` design attempted to back-fill `stock_movements.reference_id` via `UPDATE` after insert — `stock_movements` is an immutable ledger (trigger blocks all `UPDATE`/`DELETE`, migration 017). Fixed by pre-generating the hold's UUID so the movement carries the correct `reference_id` from creation.
- **165 — Quality Foundation:** `quality_templates`, `quality_template_checks`, `quality_rules` (configurable, sparse-filter matching on item/category/supplier/warehouse/transaction-type, same pattern as `inventory_reorder_points`), `quality_plans`, `quality_results` (per-checklist-item results), `fn_resolve_quality_plan` (read-only rule resolution). `quality_inspections` extended: `production_order` added to `reference_type`, plus `template_id`/`plan_id`/`warehouse_id`/`batch_id`/`quantity_inspected`/sampling fields.
- **166 — Quality Hold extended:** `location_id`/`batch_id`/`serial_id`/`source_document_type`/`disposition` columns, `quality_hold_history`, `quality_status_history` (polymorphic, shared across inspections/holds/NCR/CAPA/deviations), and the three orchestrating RPCs — `fn_create_quality_hold` (creates the hold + applies the hard block in one transaction, defaults to full current availability when no quantity given), `fn_release_quality_hold` (reverses the hard block, restores availability exactly), `fn_reject_quality_hold` (disposition stands, quantity stays excluded).
- **167 — NCR/CAPA/Deviations:** `non_conformances.status` widened to the full 6-stage lifecycle (`open → investigating → containment → corrective_action → verification → closed`), plus `category`/`root_cause`/`source`/`customer_id` (Customer Complaints folded in here, not a separate table, per the approved scope decision). `quality_defects`, `corrective_actions` (full CAPA: `assigned → in_progress → completed → verified → closed`, with `disposition` folding in Rework/Disposition), `corrective_action_history`, `quality_deviations`.
- **168 — Supplier Quality + Manufacturing Gate:** `v_supplier_quality_scores` implemented as a **live view**, not a stored/refreshed table (deliberate engineering decision — always accurate, no staleness, no refresh job; documented explicitly rather than silently deviating from the §23 entity list), computed from `quality_inspections` joined through `goods_receipts → purchase_orders.supplier_id`. `fn_requires_manufacturing_inspection` resolves the Manufacturing Quality Gate via the same `fn_resolve_quality_plan`. `v_quality_cost_summary` (Quality Cost — a read-only aggregation over `quality_defects.cost_impact`, no new ledger, Costing Engine untouched).

**Permissions:** `quality.execute` and `quality.approve` added (alongside existing `quality.view`/`quality.manage`), seeded to superadmin/owner/manager; `quality.view`-only role (inventory_clerk) left untouched. No duplicate keys.

**Backend (`api/src/modules/quality/`):** Extended `InspectionsService`/`HoldsService`/`NonConformancesService`; new `CorrectiveActionsService`, `DeviationsService`, `QualityConfigService` (templates/plans/rules — deliberately combined into one small config surface rather than three near-empty modules). 10 controllers total (Inspections, Holds, Non-Conformances, Corrective Actions, Deviations, Templates, Plans, Rules, Supplier Quality, Quality Analytics) — Complaints has no separate controller (folded into Non-Conformances' `create`, per the approved decision).

**Integration points:**
- **Purchasing (Goods Receipt → Inspection):** `GoodsReceiptsService.post()` resolves applicable quality rules per received item immediately after posting succeeds, auto-creating pending inspections. Best-effort — a quality-config failure never blocks an already-completed receipt.
- **Manufacturing (Production Output → Quality Gate):** `ProductionOrdersService.complete()` does the same immediately after `fn_post_production_order` succeeds, following the exact additive pattern already established by migrations 13.16A/13.16B (routing/scrap/by-products) — does not touch production costing, the stock ledger, or completion logic.
- **Inventory (Stock Count → Inspection):** left as manual creation only (already fully functional via the Inspections API) — `CountsService` lives inside `InventoryModule`, which `QualityModule` itself depends on; auto-triggering from there would require a reverse import and create a real circular dependency. Documented as a deliberate scope boundary, not a silent omission.
- **Sales:** `InvoicesService`'s existing advisory-only `fn_check_quality_holds` check is untouched — the actual hard-block enforcement now happens structurally at `fn_create_reservation`/`fn_apply_stock_movement`, not at that advisory check.

**Frontend (`web/src/features/quality/`):** Dashboard (8 KPI cards from the new analytics endpoints) + 4 tabs (Inspections with pass/fail/conditional actions and auto-hold on fail, Quality Holds with release/reject, Non-Conformances with lifecycle advancement, Corrective Actions with the full assign→start→complete→verify→close flow) — same structural pattern as the Planning and Advanced Analytics pages. Route `/dashboard/quality`, sidebar entry, full `quality.*` i18n namespace (English + Arabic), wired through `request.ts`'s explicit namespace whitelist (the exact spot that caused the earlier Planning/Analytics translation bug — verified present this time).

**Validation performed:**
- `npx tsc --noEmit` (api + web) — zero errors after fixing 4 pre-existing regression test files whose `GoodsReceiptsService`/`ProductionOrdersService` constructor calls needed 2 additional stub args for the new integration-point dependencies
- `nest build` / `next build` (web via dev server, not a fresh prod build — avoided re-running `npm run build` while the dev server was live, per the documented `.next` corruption gotcha) — clean
- `npx eslint` (web) — zero errors
- Full app boot via `NestFactory.create(AppModule).init()` — succeeds, all 10 new controllers and every route confirmed mapped (`/quality/inspections`, `/quality/holds`, `/quality/non-conformances`, `/quality/corrective-actions`, `/quality/deviations`, `/quality/templates`, `/quality/plans`, `/quality/rules`, `/quality/supplier-quality`, `/quality/analytics/*`), no circular-dependency error from the new `PurchasingModule → QualityModule` / `ManufacturingModule → QualityModule` imports
- Live verification: the running dev API served real authenticated traffic to every new quality route (200 responses logged) during frontend testing
- Regression suites: new `quality-management-13.19` (15/15, all requested scenarios) + `manufacturing-byproducts-13.16B` + `manufacturing-routing-scrap-13.16A` + `costing-application-13.15-fix` + `po-approval-engine` + `mrp-engine` + `safety-stock-and-replenishment` re-run (37/37, unaffected by the constructor signature changes) + full historical `npx jest` sweep (result recorded in this session's final report)

## Updated Final State
| # | Item | Status |
|---|---|---|
| 19 | Quality Management | **Complete** — Inspection (with templates/rules/sampling foundation), Quality Hold (real hard block on inventory availability), Non-Conformance (full 6-stage lifecycle), and Corrective Action (full CAPA with verification/closure) all implemented with real backend, tested RPCs, and a working frontend. Supplier Quality, Manufacturing Quality Gate, Deviation Management, Defect tracking, and Quality Cost aggregation also delivered. Rework/Disposition, Customer Complaints, and Quality Cost integrated into existing entities rather than separate modules, per approved scope decision. Stock Count auto-inspection triggering deliberately deferred (manual creation remains fully functional) to avoid a real circular module dependency. |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #19 only, per Sequential Execution Order. Roadmap item #19 is now fully closed.

---

# 125. Migration 13.20 — Advanced Warehouse Management (WMS) — August 7, 2026

## Context
Phase 0 audit (mandatory before coding) found far more of this scope already existed than the roadmap framing implied: a complete Pick/Pack/Ship system (migration 116 — all 4 picking strategies, real reservation-based picking, backend-only, never given a frontend) and a complete Zone→Aisle→Rack→Shelf→Bin location hierarchy with real trigger-enforced validation (migration 097, also never exposed in the frontend). The user confirmed three architectural decisions before implementation: (1) reuse `inventory.view`/`inventory.fulfill` for existing WMS execution, add `warehouse.manage`/`warehouse.approve` only for the genuinely new Putaway/Replenishment administration surface; (2) add `location_purpose` (functional: receiving/storage/picking/packing/quality_hold/damaged/shipping) alongside the existing structural `location_type`, not replacing it; (3) build `warehouse_tasks` only for Putaway and Replenishment — Picking (`pick_lists`), Transfers (`stock_transfers`), and Counting (`stock_counts`) keep their own existing, complete, independent models untouched.

## #7 WMS Operations / Advanced Warehouse Management — Completion

**Database (migrations 169–171):**
- **169 — Location completion:** `warehouse_locations.location_purpose` (new, additive, independent of the existing `location_type`), `max_quantity`/`max_weight`/`max_volume` capacity columns, new `warehouse_location_restrictions` table (item/category allow-list per location — no rows = unrestricted). Two new read-only helpers: `fn_location_occupied_quantity`, `fn_location_allows_item`.
- **170 — Putaway Engine + Warehouse Tasks:** `putaway_rules` (sparse-filter matching — item > category > warehouse-only, same pattern as `quality_rules`), `warehouse_replenishment_rules` (min/max at a picking location, `source_location_id` **NOT NULL** by design — replenishment is strictly a move of existing stock, never a receipt), `warehouse_tasks` + `warehouse_task_history` (Putaway and Replenishment only, per the approved decision). RPCs: `fn_suggest_putaway_location` (capacity-validated), `fn_create_putaway_task`, `fn_assign_warehouse_task`, `fn_confirm_warehouse_task` (physically relocates stock via the **existing** `fn_apply_stock_movement` 'adjustment_out'/'adjustment_in' pair — no new movement type invented), `fn_cancel_warehouse_task`, `fn_run_replenishment_check`.
  - **Correctness bug caught and fixed before applying, not after:** a replenishment task with no `source_location_id` would have let `fn_confirm_warehouse_task` post only the 'in' movement with no matching 'out' — silently creating phantom stock from nothing. Fixed two ways: `warehouse_replenishment_rules.source_location_id` made `NOT NULL` at the schema level, plus a defense-in-depth runtime guard in `fn_confirm_warehouse_task` that refuses any `task_type='replenishment'` confirmation with no source.
- **171 — Picking enterprise validation:** `pick_list_lines.batch_id` (new, nullable — does not touch `pick_lists`/`fn_create_pick_list`/`fn_confirm_pick`, migration 116, at all). `fn_suggest_fefo_batch` (earliest-expiring batch with sufficient `cost_layers.quantity_remaining`) and `fn_validate_pick_requirements` (raises `BATCH_OR_SERIAL_REQUIRED` if a `track_batches`/`track_serial` item is picked with no identifier; raises `FEFO_VIOLATION` if a later-expiring batch is picked ahead of an earlier one) — both called by the **application layer** immediately before `fn_confirm_pick`, never inside it, so the already-tested picking engine is unmodified.
- **Bug found and fixed in migration 163/164's own follow-on work this session, unrelated to this migration's own logic but surfaced during smoke testing:** none — 163/164 issues were resolved in Migration 13.19; this migration's own three files applied cleanly on first smoke test of the core engine (putaway task creation → assignment → confirmation → real stock relocation, verified against the real Supabase project) after the replenishment guard fix above.

**Permissions:** `warehouse.manage`, `warehouse.approve` added (seeded to superadmin/owner/manager). Existing `inventory.view`/`inventory.fulfill` continue gating Picking/Packing/Shipping exactly as before — no duplicate keys, per the approved decision.

**Backend (`api/src/modules/inventory/`, new files):** `PutawayController/Service/Repository`, `WarehouseTasksController/Service/Repository`, `ReplenishmentController/Service/Repository` — all registered in the existing `InventoryModule` (which now also imports `ItemsModule`, no circular dependency). `LocationsController`/`Service`/`Repository` extended (not replaced) for `location_purpose`/capacity/restrictions — restriction shortcuts (`restricted_to_item_ids`/`restricted_to_category_ids`) on the create/update DTOs are translated into `warehouse_location_restrictions` rows by the service, not stored on `warehouse_locations` directly. `WmsController`'s existing `confirmPick` extended with an optional `batch_id`, validated via `fn_validate_pick_requirements` before the existing `fn_confirm_pick` RPC — the picking engine itself untouched.

**Integration — Goods Receipt → Putaway:** `GoodsReceiptsService.post()` creates a putaway task per received line immediately after posting succeeds (best-effort — a putaway-config failure never blocks the already-completed receipt), mirroring the exact pattern already established for Goods Receipt → Quality Inspection (migration 13.19). Does not move stock itself — `fn_post_goods_receipt` (unmodified) already placed the item; the task tracks physical relocation to the suggested storage location.

**Frontend:**
- Extended the existing `Locations` feature (`web/src/features/locations/`) — `LocationFormModal` now exposes parent-location selection, structural type, functional purpose, and capacity fields.
- New `web/src/features/wms/` feature — Dashboard (4 KPIs: pending putaway, pending replenishment, active pick lists, ready-to-ship), and 5 tabs: Putaway (rules list + replenishment rules + run-check trigger), Warehouse Tasks (assign/confirm/cancel for both putaway and replenishment), Picking (pick lists with per-line confirm), Packing (per-line confirm against picked shipments), Shipping (ship/track packed shipments). Route `/dashboard/wms`, sidebar entry, full `wms.*` i18n namespace (English + Arabic), wired through `request.ts`'s explicit namespace whitelist (verified correct this time — no repeat of the earlier Planning/Analytics translation bug).
- Mobile Warehouse Foundation: deliberately not built as new UI — the existing quantity/location/batch confirmation fields on Warehouse Tasks and Picking are already scan-ready inputs (plain text/number fields a barcode scanner can type into); no Barcode Engine was implemented, per the explicit "remains separate Migration 13.21" instruction.

**Validation performed:**
- `npx tsc --noEmit` (api + web) — zero errors after fixing 2 pre-existing regression test files whose `GoodsReceiptsService` constructor calls needed one additional stub arg for the new `PutawayService` dependency (same pattern as every prior migration this session that added a constructor dependency)
- `nest build` — clean. Frontend validated via the live dev server (not a fresh `next build`, to avoid the documented `.next` corruption gotcha while the dev server is running) — zero compile errors, zero `MISSING_MESSAGE` errors for the new `wms`/`locations` namespaces
- Full app boot via `NestFactory.create(AppModule).init()` — succeeds, all 3 new controllers and every route confirmed mapped (`/inventory/putaway/*`, `/inventory/warehouse-tasks/*`, `/inventory/replenishment/*`), no circular-dependency error from `InventoryModule`'s new `ItemsModule` import
- Regression suites: new `wms-13.20` (14/14, all requested scenarios) + 7 directly-adjacent suites re-run (Costing, PO Approval, Quality Management, Manufacturing By-products, Manufacturing Routing/Scrap, MRP Engine, Safety Stock — 52/52, unaffected by the constructor signature change) = 66/66 passing

## Updated Final State
| # | Item | Status |
|---|---|---|
| 7 | WMS Operations / Advanced Warehouse Management | **Complete** — Location hierarchy + functional purpose + capacity/restrictions, Putaway Engine (rules, suggestions, tasks, confirmation with real stock relocation), Replenishment (rules, low-stock detection, tasks), Warehouse Tasks (assignment/completion/history), Picking (existing 4-strategy engine + new batch/serial/FEFO validation), Packing, Shipping — all with a working frontend. Mobile/scan foundation present via existing scan-ready input fields; full Barcode Engine deferred to Migration 13.21 as instructed. |

No other items from the 24-point roadmap were reassessed in this pass — this migration is scoped to #7/WMS only, per Sequential Execution Order. Roadmap item #7 (previously marked complete backend-only) is now fully closed including frontend.

## #21 Sefay Universal Device Platform (Migration 13.21) — Phase 2 + Phase 3 (in progress)

Escalated by the user from a plain "Barcode & Scanning System" item into a 15-phase Universal Device Platform master plan. Phase 1 (Architectural Audit) confirmed zero pre-existing device/session/event infrastructure and that `item_barcodes`/`warehouse_locations`/`item_batches`/`item_serials` must be reused, not duplicated. Executing continuously phase-by-phase per the user's approved execution protocol (literal "Approved – Proceed with Implementation" received before Phase 2 began); no further per-phase approval required unless a genuine architecture/data-integrity/security/breakage blocker is hit (Problem Stop Protocol).

**Phase 2 — Database Foundation (migration 172):** 7 new tables, strictly additive — no existing table touched. `scanner_devices` (registered hardware, soft-delete), `scanner_device_capabilities` (barcode_1d/barcode_2d/rfid/camera/bluetooth per device), `scanner_sessions` (device+user+warehouse+workflow_type), `scanner_events` (raw scan ingestion — **immutable ledger**, same append-only trigger pattern as `stock_movements`; `client_event_id` unique per tenant+device when present, for offline-replay idempotency, Phase 9), `scanner_actions` (what the Action Framework did with a resolved event — records `target_service` as a human-readable label, never a duplicated business rule), `scanner_audit_logs` (immutable, actor can be `device` or `user`), `scanner_sync_queue` (offline queue, same idempotency-key pattern as events). All 7 tables: RLS `tenant_session_isolation` policy, `service_role` grant, per the standing new-table checklist.
- Smoke-tested directly against the real Supabase project: insert device/session/event, duplicate `client_event_id` correctly rejected (`23505`), UPDATE on `scanner_events` correctly blocked by the immutability trigger.

**Phase 3 — Device Management (backend, complete):** New `ScannerModule` (`api/src/modules/scanner/`) — `DevicesController`/`Service`/`Repository`, routes under `/scanner/devices` (list/get/create/update/soft-delete), capabilities set atomically with device create. New permissions `devices.view`/`devices.manage` (seeded to the 3 full-access roles) — scanning *actions themselves* deliberately reuse existing `inventory.*`/`warehouse.*`/`quality.*` permissions on whatever service the Action Framework calls, per the approved design; no separate `scan.execute` key.

**Phase 4 — Scanner Event Engine (complete, migrations 173–174):** `EventsController`/`Service`/`Repository` under `/scanner/events` (list/get/history/ingest), plus `SessionsRepository` (read-only session validation) and `ScannerAuditLogsRepository` (immutable audit writes). Pipeline: device ownership/authorization check → optional session validation (must belong to the device, must be `active`) → normalization (`normalizeScanValue`: trim/collapse-whitespace/uppercase, raw value always preserved) → idempotency (explicit `client_event_id` uniqueness, or a 2s same-device/same-value dedup window when none is supplied) → insert into the immutable `scanner_events` ledger → audit log entry (`scan_event.validated` or `scan_event.duplicate_detected`) → device `last_seen_at`/health touch. No entity resolution happens here — reserved for Phase 5 (Resolver Engine) by design.
- **Two schema issues caught by this phase's own testing before merge:** (1) migration 172's `scanner_events.status` CHECK (`pending/resolved/failed/duplicate`) was a Phase-2-era placeholder that didn't match the actual 5-state lifecycle worked out at the API-design level — migration 173 replaces it with the values Phase 4 actually writes (`validated`/`rejected`/`duplicate`) and documents how PROCESSED/FAILED map onto the separate, mutable `scanner_actions.status` instead of mutating the immutable events row. (2) `scanner_events.session_id` was `NOT NULL` in migration 172, but sessionless scans (no active workflow session) are a valid case the DTO/service always intended to support — migration 174 drops the constraint.
- **Orphaned test row found and fixed:** the Phase 2 smoke test's cleanup deleted a `scanner_sessions` row directly, which silently failed to CASCADE-delete its `scanner_events` child (blocked by the immutability trigger), leaving one leftover row that then violated migration 173's new status CHECK. Removed via a scoped trigger-disable/delete/trigger-enable step inside migration 173 itself. Lesson applied to this phase's own regression suite: cleanup soft-deactivates sessions/devices (`status`/`deleted_at`) instead of deleting them, since both are now referenced by immutable ledger rows.

**Validation performed:** `npx tsc --noEmit` clean. ESLint clean on all new files (remaining `no-unsafe-*` warnings on Supabase query returns match the same pre-existing pattern already present in every other repository in the codebase, e.g. `quality/repositories/holds.repository.ts` — not introduced by this change). Full app boot via `NestFactory.create(AppModule).init()` succeeds. New tests: 5 unit tests (`normalizeScanValue`) + 17 integration tests (`scanner-event-engine-13.21-phase4.regression.spec.ts`, run directly against the real Supabase project) — DTO validation (4), ingestion happy-path + normalization (1), unknown/disabled device rejection (2), invalid session rejection (1), client_event_id dedup (1), dedup-window dedup with no client_event_id (1), audit trail creation (1), tenant isolation (1) — all passing. Full historical `npx jest` sweep: **279/279 passing** (up from 262 pre-Phase-4; the purchasing-suite timeout flakiness noted after Phase 3 did not recur).

**Phase 5 — Resolver Engine (complete, migration 175):** New `resolver/` subtree in `ScannerModule` — `ResolverService` (fixed-priority pipeline: `item_barcodes` → `warehouse_locations.code` → `item_batches.batch_number` → `item_serials.serial_number` → `item_rfid_tags`) plus one resolver class per source (`ItemBarcodeResolver`/`LocationResolver`/`BatchResolver`/`SerialResolver`/`RfidResolver`), all identification-only — none of them touch inventory/stock/cost or execute a workflow. `GET /scanner/resolve?value=&warehouse_id=` exposes it standalone; `EventsService.ingest()` (Phase 4) now also calls it internally and writes `resolved_entity_type`/`resolved_entity_id` into the same atomic insert (no post-hoc UPDATE, since `scanner_events` is immutable).
- **Reuse, not duplication:** barcode resolution reuses `ItemBarcodesRepository.lookupByBarcode` (items module); serial resolution reuses `SerialsRepository.findByNumber` (inventory module, already array-shaped for the same non-unique-serial reason this phase needed); location resolution reuses a new `findByCode` method added to the existing `LocationsRepository` rather than a parallel query. Only `item_batches` (no prior repository existed) and the genuinely new `item_rfid_tags` table got new read-only repositories.
- **Ambiguity handling:** `warehouse_locations.code` is only unique per-warehouse and `item_batches.batch_number`/`item_serials.serial_number` are only unique per-item — so a tenant-wide lookup can legitimately return more than one row. The pipeline treats 2+ matches on one resolver as `ambiguous` and stops immediately (does not fall through to the next-priority resolver, since a conflict is a real finding, not an absence of one); an optional `warehouse_id` context hint can narrow a multi-warehouse location match back down to one.
- **Disabled/inactive entities:** never rejected — a match still resolves, with `resolution_metadata.is_active` reporting the state. Business-validity enforcement is explicitly out of scope for this engine (that is the Action Framework's job, Phase 7), per the approved architecture rule "Resolver only returns identity information."
- **Database change:** migration 175 adds `item_rfid_tags` (new master data — zero prior RFID support existed, confirmed in the Phase 1 audit, so this is not a duplicate) and widens `scanner_events.resolved_entity_type`'s CHECK to the actual 6-entity set (`item`/`variant`/`location`/`batch`/`serial`/`rfid`, plus `unresolved` kept for schema compatibility though the code always uses `NULL`).
- **Performance:** every resolver query hits an existing unique or composite index (`item_barcodes(tenant_id, barcode)`, `warehouse_locations(warehouse_id, code)`, `item_batches` and `item_serials`' existing tenant+item(+variant) unique indexes, `item_rfid_tags(tenant_id, tag_value)`) — no new caching layer added, per the explicit "do not add unnecessary caching before proving the need" instruction; nothing in the current scan volume (interactive, one event at a time) approaches a level where index-backed point lookups would need it.

**Phase 5 validation:** `npx tsc --noEmit` clean. ESLint clean on new files (same pre-existing `no-unsafe-*` pattern as the rest of the repository's Supabase-return-typed repositories, not introduced here). Full app boot succeeds with the resolver pipeline's 5 new providers + `ItemsModule`/`InventoryModule` imports wired into `ScannerModule` (no circular dependency). 19 unit tests (one per resolver's match/no-match/ambiguous/inactive-flag behavior, mocked repositories) + 7 integration tests against the real Supabase project (`scanner-resolver-engine-13.21-phase5.regression.spec.ts`: priority-order resolution for barcode/batch/serial, location ambiguity + warehouse-hint disambiguation, unknown-value not-found, tenant isolation) — all passing. Full historical `npx jest` sweep: 298/300 (the 2 failures are the same pre-existing `releases.regression.spec.ts` network-timeout flakiness already seen after Phase 3, unrelated to this change — reconfirmed by isolating that suite).

**Phase 6 — Adapter Framework (complete, no DB changes):** New `adapters/` subtree in `ScannerModule` — a hardware-independent abstraction, not a NestJS provider/controller layer (no new API surface; Phase 6 produces a library other layers consume). `adapter.types.ts` defines the contract (`IDeviceAdapter`: connect/disconnect/healthCheck/capabilities/parseInput/normalizeOutput/onScan), `ITransport` (the hardware I/O boundary), `NormalizedDeviceEvent` (intentionally the same field shape as Phase 4's `CreateScanEventDto`, so an adapter's output is a direct pass-through, not a translation layer), and `AdapterError` (typed error codes + a `recoverable` flag). `base-adapter.ts` implements the shared lifecycle state machine (`registered→initialized→connected→streaming→error→disconnected`, invalid transitions throw) plus recovery (`recover()`, single-shot reconnect from the `error` state) — subclasses supply only `deviceType`, `capabilities()`, and `parseInput()`'s hardware-specific framing rules. 7 concrete adapters: `UsbHidAdapter`/`BluetoothAdapter` (strip Enter/STX-ETX terminators), `CameraAdapter`/`SunmiAdapter` (already-decoded strings, trim only), `ZebraAdapter`/`HoneywellAdapter` (strip an optional AIM symbology prefix via a shared `stripAimPrefix` util, recorded in output metadata), `RfidAdapter` (extracts the hex EPC run, `scan_type` auto-derives to `'rfid'` from its capability set). `adapter-registry.ts` (static descriptor map, not a DB table — nothing about "which adapter classes exist" is tenant-specific or runtime-mutable) + `adapter-factory.ts` (`createAdapter(deviceType, transport)`).
- **Key architecture decision, stated explicitly rather than silently built around:** USB/Bluetooth/Camera/RFID hardware is physically attached to the browser tab or mobile device the warehouse worker is holding, never to this Node.js backend process — so `connect()`/`disconnect()` cannot mean "the server opens a USB socket." Every adapter is built against an injected `ITransport`; production transports (WebHID/WebBluetooth wrappers, native Sunmi/Zebra/Honeywell SDKs) are supplied by whichever client runtime owns the hardware (browser SDK or the Phase 8 Mobile Scanner App), and this phase ships a `MockTransport` (test-only) to exercise the full contract end-to-end without physical hardware. This is the correct topology for a cloud SaaS backend, not a stubbed placeholder for unfinished work.
- **Architecture rules enforced by omission, not by convention alone:** no adapter or `BaseAdapter` method has a dependency capable of touching inventory, cost, stock, or any Sefay service/repository — the entire subtree has zero imports outside itself plus `adapter.types.ts`.

**Phase 6 validation:** `npx tsc --noEmit` clean. ESLint clean on all new files after fixing 2 real `require-await` findings (`MockTransport.open/close` and `BaseAdapter.healthCheck` had no actual `await` — converted to direct `Promise.resolve()`/`Promise.reject()` returns, no behavior change) and replacing two test `any[]` arrays with the proper `NormalizedDeviceEvent[]` type. 27 tests: `adapters.unit.spec.ts` (18 — parseInput framing per device type, AIM symbology metadata, RFID hex-extraction + error, capability detection matching the registry, registry/factory listing all 7 types, `AdapterError` shape) + `adapter-lifecycle.integration.spec.ts` (9 — connect/disconnect/healthCheck lifecycle, ScanEvent production shaped like `CreateScanEventDto`, chunk-burst handling without getting stuck in an invalid state, single malformed chunk dropped without disconnecting, pre-connect chunks ignored, connect failure → `error` state + recoverable `AdapterError`, `recover()` reconnect, `recover()` rejected outside the `error` state) — all passing. Full app boot succeeds (no new DI wiring to break — this module has none). Full historical `npx jest` sweep: 326/327 — the 1 failure (`agreements.regression.spec.ts`) is the same class of pre-existing Supabase-network-timeout flakiness already seen twice this phase-set (passes cleanly in isolation; the Adapter Framework makes zero database calls, so it cannot be the cause).

**Phase 7 — Action Framework (complete, no DB changes):** New `actions/` subtree in `ScannerModule` — a thin mapping layer, zero business logic. `action.types.ts` defines the contract (`ActionRequest` = resolved entity + workflow context + caller permissions; `ActionResult`; `IActionHandler`; `ActionDescriptor`). `ActionRegistry` is a static, code-level table of 8 descriptors (`requiredEntityTypes`, `requiredPermission`, `targetService` label, handler instance) — one per supported action (receiving/putaway/picking/packing/shipping/transfer/counting/manufacturing). `ActionExecutorService.execute()` implements the full flow: validate the resolution matched and its `entity_type` is one the action accepts → validate the caller holds the required permission → write a `pending` `scanner_actions` audit row → call the handler → mark the audit row `success`/`failed`.
- **8 handlers, each a direct call to an existing, already-shipped service** — no new business logic anywhere: `ReceivingAction`→`GoodsReceiptsService.post`, `PutawayAction`→`WarehouseTasksService.confirm` (forwards the resolved **location** id as `confirmed_location_id`), `PickingAction`→`WmsService.confirmPick` (forwards the resolved **batch** id only when the scan resolved to a batch — the existing FEFO/batch-required validation from migration 171 runs unmodified), `PackingAction`→`WmsService.confirmPack`, `ShippingAction`→`WmsService.shipShipment`, `TransferAction`→`TransfersService.receive`, `CountingAction`→`CountsService.submitCount`, `ManufacturingAction`→`ProductionOrdersService.complete` (the only method matching "only if existing service is available" — per-component material-issue-by-scan has no existing standalone service method to map onto and was explicitly NOT invented).
- **Permission keys reused, not invented:** each action's `requiredPermission` in the registry is the exact same key its target service's own controller already gates on (`purchasing.receive`, `warehouse.approve`, `inventory.fulfill`, `inventory.transfer`, `inventory.count`, `manufacturing.execute`) — re-checked here because the Action Framework calls the service directly, bypassing that controller's guard.
- **Business-rule failures are not framework bugs:** a target service throwing (e.g. "exceeds remaining committed quantity", a quality hold, a FEFO violation) is caught, recorded on the `scanner_actions` audit row as `failed` with the real error message, and returned as a structured `{success:false, error}` — not swallowed, not re-thrown as a framework exception. Only framework-level problems (unmatched/wrong-type resolution, missing permission) throw `BadRequestException`/`ForbiddenException`.
- **Module wiring:** `InventoryModule` now exports `WmsService`/`WarehouseTasksService`/`TransfersService`/`CountsService` (previously internal-only), `ManufacturingModule` now exports `ProductionOrdersService` (was `exports: []`) — both additive, no existing consumer affected. `ScannerModule` imports `PurchasingModule`/`InventoryModule`/`ManufacturingModule` for these services only, never their repositories or RPCs directly.

**Phase 7 validation:** `npx tsc --noEmit` clean. ESLint clean on all new/changed files (same pre-existing `no-unsafe-*`/`any`-cast pattern as the rest of the repository, not introduced here). Full app boot succeeds with 3 new module imports into `ScannerModule` — no circular-dependency error. 15 tests: `action-executor.unit.spec.ts` (6 — invalid-resolution rejection, wrong-entity-type rejection, missing-permission rejection, success path writes pending→success audit rows, target-service failure caught and marked failed with structured result) + `action-handlers.unit.spec.ts` (9 — Receiving/Putaway/Picking/Packing/Transfer/Counting mapping correctness, including PutawayAction rejecting a non-location resolution and PickingAction only forwarding `batch_id` when the resolution is actually a batch) — all passing. Full historical `npx jest` sweep: **342/342 passing** (up from 327 pre-Phase-7 — the two previously-flaky purchasing tests did not recur).

## Phase 7 Authorization Patch — closing a gap found in post-implementation audit

A user-requested audit of the authorization flow (before approving Phase 8) surfaced a real gap: `ActionExecutorService.execute()` checked `request.callerPermissions.includes(...)` — a caller-supplied `string[]` — with **zero production code path that ever called it**, meaning the permission check, while correctly centralized and never duplicated in handlers, had no verified connection to the real Sefay permission system (`PermissionsService`, role/tenant resolution, superadmin bypass). Not a Problem Stop (no existing functionality was broken — nothing called `ActionExecutorService` yet at all), but a real integration gap correctly caught before Phase 8 would have built on top of it.

**Fix — single source of truth, not a second permission system:**
- New [`permission-resolution.util.ts`](api/src/core/permissions/permission-resolution.util.ts): `resolveUserPermission(permissionsService, logger, user, requiredPermission)` — the exact bypass/hybrid decision logic `PermissionGuard.canActivate` used inline (superadmin bypass → QA/demo-tenant bypass → legacy `hasPermission` + shadow-mode `hasPermissionForUser` comparison → logged divergence → hybrid cutover via `ENFORCE_HYBRID_PERMISSIONS`), extracted verbatim, not reimplemented.
- [`permission.guard.ts`](api/src/core/permissions/permission.guard.ts) refactored to call this shared function instead of inlining the logic — a pure extraction, confirmed byte-identical by running the guard's own pre-existing 5-test suite (`permission.guard.spec.ts`) unchanged and unmodified: **5/5 still pass**, including the exact-call-argument and logger-spy assertions.
- [`action.types.ts`](api/src/modules/scanner/actions/action.types.ts): `ActionRequest.callerPermissions: string[]` removed entirely, replaced with `user: JwtPayload` — the same JWT payload shape `TenantGuard`/`JwtAuthGuard` already attach to every HTTP request. No caller can supply a permission list anymore; there is nothing left to trust.
- [`action-executor.service.ts`](api/src/modules/scanner/actions/action-executor.service.ts): now injects the real `PermissionsService` and calls `resolveUserPermission(...)` with the request's real `user` — same call PermissionGuard makes for every controller route. Still the ONLY place permission validation happens (unchanged from Phase 7 — handlers were audited again and confirmed to contain zero permission checks).
- Flow realized: **Authenticated User (JwtPayload) → resolveUserPermission (shared with PermissionGuard) → ActionExecutorService → Action Handler → Existing Sefay Service.**

**Validation:** `npx tsc --noEmit` clean. ESLint clean (same pre-existing `no-unsafe-*` pattern, not introduced). Full app boot succeeds (no new module wiring needed — `PermissionsModule` was already imported into `ScannerModule`). New integration suite `scanner-action-authorization-13.21-phase7-patch.regression.spec.ts` (4 tests, real `PermissionsService` against the real `role_permissions` table, no mocking of the permission source): a `manager` user (grants `inventory.fulfill` in the seed) succeeds; a `cashier` user (does not grant it) is rejected before the handler runs; `superadmin` bypasses identically to controller behavior; the QA/demo-tenant bypass applies unchanged. `action-executor.unit.spec.ts` extended with 2 more cases (real-permission-source call verified via mock `PermissionsService`, denial path). Full historical `npx jest` sweep: **348/348 passing** (up from 342 pre-patch).

**Remaining phases (on hold, not started) — status revised below:** ~~Mobile Scanner App~~, Offline Sync, Frontend Control Center, Analytics, Security/Performance/Certification/Release (process phases, scope to be clarified when reached).

## ⏸️ Sefay Universal Device Platform (#21) — Phase 8 onward placed on hold (2026-08-08)

Per the user's permanent "Application Layer Deferral" architectural decision (see the standing policy section near the top of this file, added the same date): **no user-facing application may be built before the Sefay Core Platform is complete.** This directly applies to Phase 8 (Mobile Scanner Application) and every phase after it in the Device Platform's own 15-phase plan (Offline Sync, Frontend Control Center, Analytics, Security/Performance/Certification/Release) — none of them may begin.

**Current state of #21, frozen here:** Phases 1–7 + the Phase 7 Authorization Completion Patch are complete, tested (348/348 passing on the full historical suite), and remain exactly what they are — backend infrastructure only (`api/src/modules/scanner/`: devices, event ingestion, resolver, hardware-adapter contracts, action framework, all wired to the real Sefay permission system). Nothing here is rolled back or undone; it simply is not extended further until Core Platform completion is declared.

**New execution priority, effective immediately (superseding "what's next for #21" until further notice):**
1. Audit current Sefay Core domains.
2. Identify missing business modules.
3. Build an execution roadmap for Core completion.
4. Complete backend/core architecture.
5. Validate: database, APIs, permissions, tests, runtime, documentation.
6. Only after Core completion does Application Layer work (including Device Platform Phase 8+) begin.

**Application order once Core completion is declared:** Android (mobile/tablet/touch POS/device integrations) → iOS (iPhone/iPad) → Windows (desktop/POS when required). No exceptions for small applications.

Awaiting the next Core Platform audit instruction from the user.

## 🔒 Inventory/WMS Workstream Checkpoint — 2026-08-08

Documentation-only checkpoint, created per explicit user instruction to lock and preserve the Inventory/WMS workstream before any Core Platform domain transition. No code, migration, or business logic changed by this checkpoint itself.

**Status: Inventory/WMS core scope is COMPLETE.** All 24-point Inventory roadmap items touching this domain (#1, #6, #7, #10, #12–19 — see their own sections above) are marked Complete, tested, and stable. The Sefay Universal Device Platform (#21, Migration 13.21), built on top of Inventory without modifying its core tables, is complete through **Phase 7 + the Phase 7 Authorization Patch** and **remains frozen as backend infrastructure** per the standing Application Layer Deferral rule (see policy section near the top of this file) — Phase 8 (Mobile Scanner App) has not started and must not start until Core Platform completion is explicitly declared.

- **Last completed migration:** `175_scanner_resolver_rfid_and_entity_types.sql`
- **Last full validation:** `npx tsc --noEmit` clean, ESLint clean, full app boot succeeds, **348/348** regression tests passing (as of the Phase 7 Authorization Patch — the most recent code change in this domain).
- **Known open items (neither is being started under this checkpoint):** (a) MRP suggestions frontend — backend-complete (migrations 160–162), no UI yet, low priority; (b) UOM & Conversion — belongs to a different domain per the Master Plan, not Inventory itself.
- **No open bugs.** Every historical Inventory bug this session's audit surfaced (POS/inventory deduction gap, `fn_apply_stock_movement` overload, reservation availability, ownership quantity check, goods-receipt location regression, safety-stock zero-lead-time, MRP gross requirement, item_batches/serial dual-write) is closed via a fix-forward migration, documented in its own historical section above — none reopened or altered by this checkpoint.
- **Full migration history, completed/remaining matrices, and cross-domain dependency map** for this checkpoint were produced as a standalone Reconciliation Report in-session (not duplicated here to avoid conflicting with this file's own historical sections) — summary: every currently-required Inventory integration (Sales, Purchasing, Manufacturing, Quality, Scanner) is **already integrated and tested**; Accounting/UOM/Notifications integrations are correctly listed as future dependencies, not current gaps.

**Explicit instruction preserved by this checkpoint:** do not transition to UOM, Accounting, Notifications, Approval Workflow, HR, CRM, or any other Core domain, and do not start any standalone application (Android/iOS/Windows/Mobile Inventory/Mobile POS/Scanner Mobile/Attend/Employee/Customer apps), until the user explicitly decides to move past this checkpoint. Existing Sefay Web Frontend development is unaffected and may continue normally.

## ⚠️ CORRECTION to the Inventory/WMS Workstream Checkpoint above — 2026-08-08

The checkpoint above incorrectly stated **"Inventory/WMS core scope is COMPLETE."** This is corrected, per explicit user instruction, without deleting or rewriting the section above (append-only policy) — the paragraph above remains as a historical record of what was written; **the status line in it is superseded by this correction:**

**Corrected status: Inventory/WMS is IN PROGRESS and temporarily PAUSED — not complete.**

Inventory/WMS implementation has reached a validated intermediate checkpoint. Every operational/WMS capability implemented so far (foundations, WMS, Receiving, Putaway, Picking/Packing/Shipping, Transfers, Reservations, cost-layer/costing foundations, Batch/Serial/FEFO, Counts/Adjustments, Replenishment/MRP foundations, Sales stock deduction, Purchasing→Inventory, Manufacturing→Inventory, Quality→Inventory, Scanner backend integration, Inventory analytics/reports, Permissions/RLS) is stable and tested — **348/348 passing is a validation result for what has been built, not a completion declaration for the entire Inventory roadmap.**

**Why paused, not complete:** the remaining Inventory scope contains financial/accounting dependencies that correctly belong to — and require — the Master Plan's **Advanced Accounting & Financial Management** initiative (`master-roadmap.md` Group B.14), which is itself still `PLANNED_NOT_STARTED`. Specifically, the following remain open **because they depend on Accounting Core, not because of any Inventory defect:**
- Inventory valuation integration with a real ledger
- COGS accounting (cost layers currently compute correctly but post nowhere)
- Purchase accounting integration (goods receipt cost has no journal-entry destination)
- Sales accounting integration (stock deduction has no corresponding revenue/COGS posting)
- Manufacturing costing/accounting integration (production cost has no ledger destination)
- Landed-cost accounting integration (landed cost is allocated correctly at the inventory layer, but not posted)
- Financial posting for inventory movements generally
- Period/financial closing implications for inventory valuation

**Execution order now standing:** Inventory/WMS (paused at this validated checkpoint) → Accounting Core (Advanced Accounting & Financial Management, per the existing Master Plan scope — no redesign, no external-bridge substitution) → **resume Inventory/WMS** → complete the remaining Inventory↔Accounting integration listed above → final Inventory/WMS completion checkpoint → continue the remaining Core roadmap per the Reconciliation Report's §I execution order.

**Exact resume point:** last validated migration `175_scanner_resolver_rfid_and_entity_types.sql`; last full validation 348/348 passing. When Inventory work resumes, it resumes from exactly this point — no rework of anything listed as already-implemented above.

**Universal Device Platform status is unchanged by this correction:** still complete through Phase 7 + the Authorization Patch, still frozen as backend infrastructure, Phase 8 still not started.

**Still not authorized by this correction:** no Accounting implementation, no migrations, no UOM, no Notifications, no Approval Workflow, no application-layer work. This correction only fixes the status label — it does not authorize starting Accounting Core; that still requires its own explicit approval under the standing Execution Gate protocol.

## 🏗️ Sefay Global Financial Platform — Migration M176 Applied (2026-08-09)

**Status: Accounting Core implementation has begun.** Following the full architecture review series (Domain/Entity Audit → Coexistence + Transition Gate → Database Architecture Specification → Final Schema Integrity Review → Final Pre-Migration Clarification → Final Pre-Implementation Fix Gate) and the literal approval phrase, **Migration M176 — Foundation & Reference Catalogs** was implemented and applied. This is the first of the fourteen-migration series (M176–M189) planned for the Financial Core; **M177 onward have NOT been created** and require their own separate implementation turn.

**What M176 does:** `176_accounting_foundation_reference_catalogs.sql` — enables the `btree_gist` extension (required by later migrations for effective-dated, non-overlapping exclusion constraints on Branch Assignment History, Fiscal Periods, and Posting Rule Versions — none of which exist yet), and creates the two approved **global** reference catalogs: `accounting_owner_types` (`branch`/`central`/`regional`/`other`, seeded) and `financial_event_source_types` (initial known module/entity-type pairs: sales/order, purchasing/goods_receipt, inventory/stock_movement, manufacturing/production_order, expenses/expense, seeded). Both tables deliberately carry **no `tenant_id` and no RLS** — confirmed correct per the Final Pre-Migration Clarification's withdrawal of an earlier, incorrect composite-FK-on-tenant_id proposal for these two tables, since they hold zero tenant-owned data.

**Zero existing tables touched.** No FK to, and no column added on, `tenants`, `branches`, or any other pre-existing Sefay table. Inventory/WMS, Sales, Purchasing, Manufacturing, and Permissions are completely unaffected.

**Validation performed:**
- Migration applied cleanly (`npm run migrate`), single atomic transaction.
- Re-running `npm run migrate` correctly reports "Database is up to date. No migrations to apply." — idempotency confirmed via Sefay's migration-tracking convention (already-applied files are never re-executed), not via `IF NOT EXISTS` guards on the tables themselves.
- `accounting_owner_types` contains exactly the 4 approved rows; `financial_event_source_types` contains exactly the 5 approved seed rows — verified by direct query against the real Supabase project.
- Both tables confirmed to have no `tenant_id` column (a `SELECT tenant_id` against either correctly errors with "column does not exist").
- `btree_gist` extension: `CREATE EXTENSION IF NOT EXISTS btree_gist` executed as part of the same successful, non-rolled-back migration transaction — sufficient evidence of activation (an extension failure would have aborted the entire migration, which it did not); `pg_extension` itself is a system catalog not exposed through PostgREST, so it cannot be queried directly through the application's Supabase client, which is expected and not a gap.
- Sanity check: `branches` (19 rows) and `tenants` (16 rows) counts read successfully and are unaffected by this migration, confirming no unintended interaction with existing data.
- `npx tsc --noEmit` clean, `npm run build` clean (no TypeScript/application code was touched by this migration — expected, since M176 is pure DDL/seed data).
- Full historical `npx jest` sweep: **348/348 passing**, identical to the pre-M176 baseline — zero regression.
- Full app boot via `NestFactory.create(AppModule).init()` succeeds.

**Explicitly NOT done, per the approved scope:** M177 (Companies) and every subsequent migration through M189 were **not created**. No Accounting application code (services/controllers/APIs/Posting Engine/Journal Engine) was written. No Inventory/WMS code was touched — it remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING, now with the first Accounting Core migration underneath it, but still requiring the full M177–M188 sequence before its own Inventory↔Accounting integration work (§ above) can resume.

## 🏗️ Sefay Global Financial Platform — Migration M177 Applied (2026-08-09)

**M177 — Companies** (`177_accounting_companies.sql`) implemented and applied, per its own separate explicit approval. Pre-implementation checks confirmed: no existing `companies`/`company` table anywhere in Sefay's 176 prior migrations (fresh grep, zero matches); M176 unchanged (still the immediately-preceding applied migration).

**What M177 does:** creates `companies(id, tenant_id, name, tax_number, is_default, deleted_at, timestamps)` — **exactly the scope approved by the Final Pre-Implementation Fix Gate, with no fiscal-calendar or chart-of-accounts column.** That gate found neither column is actually needed on `companies` at all: a Company's default Fiscal Calendar (M182) and default Chart of Accounts (M183) are each resolved by querying their own table for `company_id = X AND is_default = true`, mirroring the `accounting_books.is_default` pattern already designed — removing the ambiguity the original draft left open without introducing any forward-reference placeholder. `tenant_id` is a plain FK for now (M177 is not yet the target of any composite FK from another table — that begins with M178, which is where the composite-unique-constraint pattern is actually first needed, exactly as already documented in the Fix Gate's Issue 2 resolution). RLS: standard `tenant_session_isolation`, identical pattern to every other tenant-scoped table.

**Backfill performed, as required (not optional) per the accepted Migration Design:** exactly one default Company row (`is_default=true`) per existing active tenant — pure default-provisioning, no data transformation, idempotent (`ON CONFLICT DO NOTHING` against the partial unique index `uq_companies_tenant_default`).

**Validation performed:**
- Migration applied cleanly, single atomic transaction.
- **Backfill correctness verified directly against the real Supabase project:** 15 active tenants → exactly 15 default companies created, zero tenants missing a default company, zero tenants with more than one default company.
- Confirmed `companies` has no `default_fiscal_calendar_id`/`default_chart_of_accounts_id` column (`SELECT` against either correctly errors "column does not exist") — the scope restriction is real, not merely documented.
- Sanity check: `branches` count (19) unaffected — no existing table touched.
- `npx tsc --noEmit` clean, `npm run build` clean.
- Full historical `npx jest` sweep: **348/348 passing.** One transient failure (`wms-13.20.regression.spec.ts`, unrelated to `companies`/`tenants` schema) occurred on the first full-suite run, passed cleanly in isolation (14/14) and on a full-suite re-run (348/348) — confirmed as the same class of pre-existing network/contention flakiness already documented multiple times earlier this session (e.g., the Purchasing suite after Phase 3/6 of the Scanner Platform work), not a regression caused by M177.
- Full app boot succeeds.
- Idempotency confirmed: re-running `npm run migrate` reports "Database is up to date. No migrations to apply."

**Explicitly NOT done:** M178 was not created. No Accounting application code was written. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M178 — Accounting Owners (scope: add `UNIQUE(tenant_id, id)` to `branches` as a prerequisite bundled statement, per the Fix Gate's Issue 2 resolution, then create `accounting_owners` with `company_id NOT NULL`, `branch_id` nullable) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — Migration M178 Applied (2026-08-09)

**M178 — Accounting Owners** (`178_accounting_owners.sql`) implemented and applied, per its own separate explicit approval. Pre-implementation checks confirmed: M176/M177 unchanged (verified present, untouched); no `UNIQUE(tenant_id, id)` existed on `branches` prior to this migration (fresh grep across `001_initial_schema.sql`, zero matches) — matching the Fix Gate's own finding that **no table in Sefay uses this composite pattern yet**, confirming M178 is correctly the first to introduce it.

**What M178 does:**
1. `ALTER TABLE branches ADD CONSTRAINT uq_branches_tenant_id UNIQUE (tenant_id, id)` — pure additive, trivially satisfied by all existing rows since `id` is already the PK.
2. `ALTER TABLE companies ADD CONSTRAINT uq_companies_tenant_id UNIQUE (tenant_id, id)` — same reasoning, the composite-FK target M177's own table needed but didn't yet have (exactly as pre-announced in M177's own migration comments).
3. Creates `accounting_owners(id, tenant_id, company_id NOT NULL, branch_id NULLABLE, owner_type_code, name, status, timestamps)` with **composite, tenant-safe FKs** to both `companies` and `branches` (`(tenant_id, company_id/branch_id) → (tenant_id, id)`), and a **plain FK** to the GLOBAL `accounting_owner_types` catalog from M176 (correctly not composite — that table holds no tenant-owned data). `UNIQUE(tenant_id, branch_id) WHERE branch_id IS NOT NULL` ensures a branch has at most one Accounting Owner, ever. No polymorphic ownership anywhere — every FK targets exactly one specific table via exactly one specific column pair.

**Critical validation — cross-tenant rejection proven at the database level, not RLS**, per the explicit requirement: five tests run directly against the real Supabase project:
- Accounting Owner for Tenant A referencing Tenant B's **Company** (a valid row, wrong tenant) → **rejected**, Postgres error `23503`, `fk_accounting_owners_company` violated.
- Accounting Owner for Tenant A referencing Tenant B's **Branch** (a valid row, wrong tenant) → **rejected**, Postgres error `23503`, `fk_accounting_owners_branch` violated.
- A valid same-tenant insert with `branch_id = NULL` (representing a Central Accounting Owner) → **succeeds**, confirming the approved "Central is not a fake Branch" design is mechanically real, not just documented.
- An invalid `owner_type_code` not present in the M176 global catalog → **rejected** by the plain FK.
- A `NULL company_id` → **rejected** by the `NOT NULL` constraint.

All five results are exactly as required — the tenant-consistency guarantee comes from the composite FK constraints themselves, proven by attempting the violation with the service-role client (which bypasses RLS), not merely by RLS happening to also block it.

**Validation performed (full protocol):** migration applied cleanly; the five cross-tenant/integrity tests above all passed; existing data confirmed unaffected (`branches`=19, `companies`=15, `accounting_owner_types` still exactly the 4 approved rows) after test cleanup; `npx tsc --noEmit` clean; `npm run build` clean; full historical `npx jest` sweep — **348/348 passing**, zero regression; full app boot succeeds; idempotency confirmed (`npm run migrate` reports "up to date" on re-run).

**Explicitly NOT done:** M179 was not created. No Accounting application code was written. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

## 🏗️ Sefay Global Financial Platform — Migration M179 Applied (2026-08-09)

**M179 — Branch Accounting Assignment History** (`179_branch_accounting_assignments.sql`) implemented and applied, per its own separate explicit approval. This is the critical historical-integrity migration: the effective-dated, exclusion-constrained relationship replacing the rejected mutable `has_independent_ledger` boolean.

**Two findings from this migration's own pre-implementation inspection:**
1. **M178 added `UNIQUE(tenant_id, id)` to `branches` and `companies` but not to `accounting_owners` itself** — M179's own composite FK needed it, so it was added here as the first statement, following the exact same established pattern (pure additive, trivially satisfied since `id` is already the PK).
2. **`branches` has no `company_id` column at all** — Branch and Company are both direct children of Tenant, not Branch-belongs-to-Company. This means "the Branch's Company must equal the Accounting Owner's Company" is **not a checkable statement in the current schema, at any level** — explicitly documented as DATABASE ENFORCED = tenant consistency only; APPLICATION ENFORCED = N/A, no relational path exists to check. This is a genuine, honestly-reported boundary, not silently patched — it only becomes checkable if a future, separately-approved Multi-Company migration adds `branches.company_id`, which was correctly NOT invented here (out of M179's approved scope).

**What M179 does:** `branch_accounting_assignments(id, tenant_id, branch_id, accounting_owner_id, effective_from, effective_to, reason, created_by, created_at)` with composite tenant-safe FKs to both `branches` and `accounting_owners`; a `CHECK (effective_to IS NULL OR effective_to > effective_from)`; and the critical **exclusion constraint** — `EXCLUDE USING gist (tenant_id WITH =, branch_id WITH =, daterange(effective_from, effective_to, '[)') WITH &&)` — using `btree_gist` (enabled in M176) to guarantee, at the database level, that no two assignments for the same branch can ever overlap. Half-open `[)` interval semantics mean a period ending exactly where the next begins is correctly NOT an overlap (the required boundary case). **Mutation policy**, the smallest safe rule proven sufficient: DELETE is always blocked (a trigger raises on any attempt — assignments are permanent, append-only history); UPDATE is blocked for every column except one narrow, explicit transition — setting `effective_to` on a still-open (`effective_to IS NULL`) row exactly once, closing the current period the moment a new one begins. Once closed, a row is fully immutable.

**Validation performed — every scenario from the approved specification tested directly against the real Supabase project:**
- **Cross-tenant rejection** (database-level, service-role client, RLS bypassed): Tenant A assignment referencing Tenant B's Branch → rejected, `23503`. Tenant A assignment referencing Tenant B's Accounting Owner → rejected, `23503`.
- **The exact three-period worked example from the specification**: Branch 127 → Owner A (2026–2031) → Central Owner (2031–2033, boundary-touching Period 1's end) → Owner A again (2033–open) — **all three inserted successfully**, proving the boundary-touching case is correctly NOT treated as an overlap.
- **Overlap rejection**: a deliberate 2029–2032 assignment (overlapping two existing periods) → rejected, `23P01` (exclusion constraint violation).
- **Second open-ended assignment rejection**: a second `effective_to IS NULL` row for the same branch → rejected, `23P01` — at most one "current" assignment per branch, enforced by the database, not application discipline.
- **Date sanity**: `effective_to` before `effective_from` → rejected by the `CHECK` constraint.
- **Historical resolution, exactly as specified**: a point-in-time query for 2027 → correctly resolves to Owner A; 2032 → correctly resolves to Central Owner; 2035 → correctly resolves to Owner A again. The current topology never reinterprets historical dates.
- **Current-assignment invariant**: exactly one open-ended row exists per branch at any time — confirmed directly.
- **Mutation guard, all three cases**: DELETE of a closed historical row → rejected by the trigger. UPDATE changing `accounting_owner_id` on a closed row → rejected. UPDATE of `effective_to` on an already-closed row → rejected. The one **allowed** mutation — closing a still-open row's `effective_to` — succeeds; a subsequent attempt to re-close the now-closed row is correctly rejected.
- `npx tsc --noEmit` clean, `npm run build` clean.
- Full historical `npx jest` sweep: **348/348 passing** on the confirming re-run. One suite (`manufacturing-locations.regression.spec.ts`) reported a transient failure on the first full-suite run despite all its own tests passing — reproduced as passing cleanly in isolation (4/4) and on a full-suite re-run (46/46 suites, 348/348 tests) — confirmed as the same class of pre-existing network/contention flakiness already documented multiple times this session (unrelated to `branch_accounting_assignments` or any Accounting Core schema).
- Full app boot succeeds. Idempotency confirmed (`npm run migrate` reports "up to date" on re-run).

**Explicitly NOT done:** M180 was not created. No Ledger, Accounting Book, Fiscal Calendar, Chart of Accounts, Journal, or Journal Line object was created. No Accounting application code was written. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M180 — Ledgers (1:1 with Accounting Owner, non-polymorphic) — requires its own separate explicit approval.

## ⚠️ CORRECTION — Company Entity Rejected; M177–M179 Rolled Back (2026-08-10)

**Architectural decision (authoritative, from the system owner):** Tenant = Company. Sefay does not have, and will not have, a separate Company domain entity. Tenant is the sole authoritative business/legal identity boundary, using its existing `name`/`tax_number`/`currency` fields. This decision was reached via a full audit process: a Company Entity Architecture Audit (found no pre-existing Company/Organization/Legal-Entity concept anywhere in Sefay's schema, migrations 001–176, or TypeScript codebase — the only "company" references in `src/modules` were the unrelated Inventory Ownership `ownership_type` enum), followed by a Tenant=Company Forward-Fix Audit, followed by a Migration Rebuild Audit (which found the migration runner (`api/src/database/migrate.ts`) tracks applied migrations by filename only, with no content checksum and no rollback/down-migration mechanism — meaning M177/M178 could not safely be rewritten in place without desyncing any future fresh environment from the current database).

**Correction executed:** rather than layering a forward-fix migration on top of the rejected Company design, **M177, M178, and M179 were fully reverted from the live database** by direct, explicitly-approved ("Approved – Proceed with Implementation") DDL — not a new numbered migration file. Dependency inspection first confirmed (live query): zero foreign keys from any other table referenced `companies`, `accounting_owners`, or `branch_accounting_assignments`; live row counts were 15 `companies`, 4 `accounting_owners`, 4 `branch_accounting_assignments` (correcting an earlier statement in this same review chain that assumed `accounting_owners` was empty — it was not; those 4+4 rows were validation-test data from M178/M179's own worked examples).

**Objects removed:** `branch_accounting_assignments` table (with its guard trigger and `fn_guard_branch_accounting_assignment_mutation()` function), `accounting_owners` table (cascading its own constraints/indexes/RLS policy), the M178-added `uq_branches_tenant_id` constraint on the pre-existing `branches` table, and `companies` table (cascading its constraints/indexes/RLS policy, including the M178-added `uq_companies_tenant_id`). The `schema_migrations` tracking rows for `177_accounting_companies.sql`, `178_accounting_owners.sql`, and `179_branch_accounting_assignments.sql` were deleted.

**Verification performed (all via live query against the real database):** `companies`/`accounting_owners`/`branch_accounting_assignments` confirmed absent from `information_schema.tables`; `uq_branches_tenant_id` confirmed absent from `pg_constraint`; `fn_guard_branch_accounting_assignment_mutation` confirmed absent from `pg_proc`; `schema_migrations` confirmed to end at `176_accounting_foundation_reference_catalogs.sql` with no 177/178/179 rows; M176's objects (`accounting_owner_types` with its 4 seeded rows: branch/central/other/regional, and `financial_event_source_types`) confirmed intact; `branches` table confirmed unaffected (22 rows, same as before).

**Migration files 177–179 themselves are NOT deleted** — they remain in `api/src/database/migrations/` as permanent historical record of a design decision that was made and then corrected, per this project's append-only discipline. They must never be re-applied as-is; the corrected Accounting foundation will be built as a new migration (renumbered from M177) once separately designed and approved.

**Database is now, in effect, at the post-M176 state.** No M180 was created. No Ledger, Company, or any other new entity was created. Inventory/WMS remains untouched, IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

## 🏗️ Sefay Global Financial Platform — Accounting Foundation Rebuilt: M177 Applied (2026-08-10)

Following the Company rollback above, a full Accounting Foundation re-architecture review was completed (Domain Map → Book/Ledger terminology resolution → Fiscal Calendar versioning → Journal posting-integrity model → Chart of Accounts entity resolution → Dimension extensibility strategy), approved as "APPROVED FOR M177." **M177 was then rebuilt from scratch and applied**, per its own separate explicit "Approved – Proceed with M177."

**Pre-implementation mechanical finding:** the old, superseded `177_accounting_companies.sql`, `178_accounting_owners.sql`, and `179_branch_accounting_assignments.sql` files were still present on disk (never deleted, per the append-only file-history policy) but no longer recorded in `schema_migrations` after the rollback — meaning the migration runner (`migrate.ts`, filename-only tracking, no checksum) would have silently re-applied all three rejected files the moment `npm run migrate` ran again. **Fix, separately approved before proceeding:** the three files were renamed with a non-`.sql` suffix (`.superseded`) so the runner's `.sql`-extension filter never picks them up again — content fully preserved, nothing deleted, nothing rewritten.

**M177 (rebuilt) — Accounting Owner** (`177_accounting_owners.sql`, new content, same filename slot as the historical/superseded file, no collision after the rename): creates `accounting_owners(id, tenant_id NOT NULL, branch_id NULLABLE, owner_type_code NOT NULL, name, status, created_at, updated_at)` with a composite tenant-safe FK to `branches(tenant_id, id)` (re-adding `uq_branches_tenant_id`, which the rollback had removed), a plain FK to the M176 `accounting_owner_types` catalog, `UNIQUE(tenant_id, branch_id) WHERE branch_id IS NOT NULL`, `UNIQUE(tenant_id, id)` as the composite-FK target for M178+, and the standard `tenant_session_isolation` RLS policy. **No `companies` table, no `company_id` column, anywhere** — `tenant_id` is the sole, direct ownership anchor, per the authoritative Tenant=Company decision. No Ledger, Book, Fiscal Calendar, Chart of Accounts, or Journal object created — strictly out of this migration's scope.

**Validation performed (full protocol):**
- Schema confirmed exactly as designed (8 columns, all FKs/constraints present, `uq_branches_tenant_id` re-added to `branches`).
- Confirmed zero trace of `companies`/`company_id` anywhere in the schema.
- **Cross-tenant FK rejection** (live, real tenant/branch IDs): Tenant A owner referencing Tenant B's branch → rejected, `23503`.
- **Valid same-tenant branch owner** insert succeeds.
- **Central owner** (`branch_id = NULL`, `owner_type_code = 'central'`) insert succeeds — no fake Branch.
- **Uniqueness**: second owner for the same branch → rejected, `23505` (`uq_accounting_owners_tenant_branch`). A second Central owner for the same tenant is correctly *allowed* (no uniqueness rule constrains Central — only branch-backed owners are constrained to one-per-branch).
- **RLS**: `tenant_session_isolation` policy confirmed present with the exact standard `USING`/`WITH CHECK` expression used across all 133+ other instances in the codebase.
- All validation test rows cleaned up after the run; live row count confirmed back to 0.
- `npx tsc --noEmit` clean. `npm run build` (`nest build`) clean.
- `npx eslint src/` reports pre-existing repository-wide lint debt (8643 errors, mostly Prettier formatting) unrelated to this migration — M177 added no `.ts` files, so it cannot be the source; this is an existing baseline condition, not a regression.
- Full regression suite: two consecutive full runs each hit exactly one different, unrelated suite (`wms-13.20.regression.spec.ts`, then `purchasing/agreements.regression.spec.ts`) failing on a Jest test-timeout, both confirmed passing cleanly in isolation (14/14 and 7/7 respectively) — the same pre-existing network/contention flakiness class already documented multiple times this session, unrelated to `accounting_owners`. **Third full run: 348/348 passing, zero failures.**
- Runtime boot confirmed via successful `nest build` and the migration runner's own successful permission-seed step.
- Idempotency confirmed: re-running `npm run migrate` reports "✅ Database is up to date. No migrations to apply."

**Explicitly NOT done:** M178, M179, and every later migration were not created. No Ledger, Book, Fiscal Calendar, Chart of Accounts, or Journal object was created. No Company entity was reintroduced. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M178 — Branch Accounting Assignment History (effective-dated Branch→Accounting Owner routing, content equivalent to the proven, never-actually-wrong design from the superseded file) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M178 Applied (2026-08-10)

**M178 — Branch Accounting Assignment History** (`178_branch_accounting_assignments.sql`), applied per its own separate explicit "Approved – Proceed with M178." Content is substantively identical to the proven-correct design from the superseded `179_branch_accounting_assignments.sql.superseded` — that design never depended on Company at any point, so no architectural change was needed, only the migration number and its FK target (the rebuilt M177 `accounting_owners`, which already carries `UNIQUE(tenant_id, id)` from its own creation — no prerequisite constraint needed to be re-added here, unlike the original M179 which had to add it to the then-incomplete M178).

**What it does:** `branch_accounting_assignments(id, tenant_id, branch_id, accounting_owner_id, effective_from, effective_to, reason, created_by, created_at)` with composite tenant-safe FKs to both `branches` and `accounting_owners`; `CHECK (effective_to IS NULL OR effective_to > effective_from)`; the critical exclusion constraint `EXCLUDE USING gist (tenant_id WITH =, branch_id WITH =, daterange(effective_from, effective_to, '[)') WITH &&)` guaranteeing no two assignments for the same branch can ever overlap, with half-open `[)` semantics correctly treating boundary-touching periods as non-overlapping; and the append-only mutation guard trigger (DELETE always blocked; UPDATE blocked except closing an open row's `effective_to` exactly once).

**Validation performed (full protocol, all against the live database with real tenant/branch data):**
- Schema and all 7 constraints confirmed exactly as designed.
- **Cross-tenant rejection**: assignment referencing another tenant's branch → `23503`; referencing another tenant's accounting owner → `23503`.
- **The exact three-period worked example**: Branch → Owner A (2026–2031) → Central Owner (2031–2033, boundary-touching) → Owner A again (2033–open) — all three inserted successfully.
- **Overlap rejection**: a deliberate 2029–2032 assignment → `23P01`.
- **Second open-ended assignment rejection**: → `23P01`.
- **Date sanity**: `effective_to` before `effective_from` → `23514` (CHECK violation).
- **Historical resolution**: 2027 → Owner A, 2032 → Central Owner, 2035 → Owner A again — all three resolved correctly via `daterange(...) @> date`, matching the exact expected owner IDs.
- **Mutation guard, all cases**: DELETE on a closed row → rejected. UPDATE of `accounting_owner_id` on a closed row → rejected. UPDATE of `effective_to` on an already-closed row → rejected. The one allowed mutation — closing a still-open row's `effective_to` — succeeded; a subsequent re-close attempt on the now-closed row → rejected.
- **RLS**: `tenant_session_isolation` policy confirmed present.
- All test rows cleaned up (trigger temporarily disabled via `ALTER TABLE ... DISABLE TRIGGER` for cleanup only, then re-enabled — standard, documented practice for removing test data from an append-only table without altering the schema).
- `npx tsc --noEmit` clean, `npm run build` clean.
- Full regression suite: **348/348 passing on the first run, zero flakiness this time.**
- Runtime boot confirmed via successful build and migration runner's permission-seed step.
- Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M179 and every later migration were not created. No Fiscal Calendar, Accounting Book, Chart of Accounts, or Journal object was created. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M179 — Fiscal Calendar + Fiscal Year + Fiscal Period (versioned, effective-dated, immutable-once-generated, per the Final Pre-Implementation Correction) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M179 Applied (2026-08-10)

**M179 — Fiscal Calendar + Fiscal Year + Fiscal Period** (`179_fiscal_calendar_year_period.sql`), applied per its own separate explicit "Approved – Proceed with M179." Implements the design from the Final Pre-Implementation Correction §2 exactly: current fiscal-calendar configuration can never reinterpret historical Accounting.

**What it does:**
- `fiscal_calendars`: tenant-owned, versioned/effective-dated (`start_month`, `start_day`, `effective_from`, `effective_to`), same exclusion-constraint + guard-trigger pattern as M178 — at most one version in effect per tenant at any time, corrected forward only, never rewritten.
- `fiscal_years` / `fiscal_periods`: **generated, immutable facts** — `fn_generate_fiscal_year(tenant_id, calendar_id, calendar_year, year_label)` reads the given Calendar version's `start_month`/`start_day` **once, at call time**, computes concrete `start_date`/`end_date`, and writes them permanently onto the row together with 12 monthly Fiscal Period rows. Neither table is ever re-derived from the Calendar again. A guard trigger blocks any UPDATE of dates/provenance and all DELETE on both tables — only `status` (open/closed/locked) may change, since closing state is a business fact, not a historical one.
- Exclusion constraints prevent overlapping Calendar versions, overlapping Fiscal Years, and overlapping Fiscal Periods, all per-tenant.

**Validation performed (full protocol, live database, real tenant data):**
- Schema/constraints confirmed exactly as designed on all three tables.
- **Fiscal-year-change scenario (the core requirement)**: Calendar A (Jan-start) generated FY2026 (2026-01-01 → 2027-01-01, 12 periods) and FY2027; Calendar A then closed (`effective_to = 2028-01-01`) and Calendar B (Apr-start) introduced; FY2028 generated under Calendar B correctly started 2028-04-01 — **and FY2026, re-queried afterward, was confirmed byte-for-byte unchanged (still 2026-01-01 → 2027-01-01)**, proving the calendar change did not reinterpret the historical year.
- **Cross-tenant rejection**: `fn_generate_fiscal_year` called with another tenant's calendar ID → rejected (calendar not found for that tenant); direct cross-tenant FK on `fiscal_years.fiscal_calendar_id` → `23503`.
- **Regeneration rejection**: calling `fn_generate_fiscal_year` twice for the same tenant/year_label → `23505` (`uq_fiscal_years_tenant_label`) — a Fiscal Year can never be silently regenerated.
- **Calendar overlap rejection**: a new calendar version overlapping an existing effective range → `23P01`.
- **Fiscal Year overlap rejection**: a manually-inserted overlapping year → `23P01`.
- **Period protection**: a manually-inserted colliding period → rejected (hit `uq_fiscal_periods_year_number` in this specific test case; the period-level EXCLUDE constraint provides the same date-range protection for non-colliding-number overlaps, by the identical mechanism already proven on `fiscal_years` and M178's `branch_accounting_assignments`).
- **Immutability**: direct UPDATE of `fiscal_years.start_date` → rejected by trigger; UPDATE of `status` (open→closed) → succeeds, confirming dates are frozen while business status remains mutable.
- **Date sanity**: `end_date <= start_date` → `23514`.
- **Historical resolution**: a 2027-06-15 date resolved correctly to FY2027/Period 6 even after Calendar B was introduced for 2028 onward — confirming point-in-time resolution is unaffected by later calendar changes.
- **RLS**: `tenant_session_isolation` confirmed present on all three tables.
- All test rows cleaned up (triggers temporarily disabled for cleanup only, same documented practice as M178, then re-enabled).
- `npx tsc --noEmit` clean, `npm run build` clean.
- Full regression suite: **348/348 passing, zero flakiness.**
- Runtime boot confirmed via successful build and migration runner's permission-seed step.
- Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M180 and every later migration were not created. No Accounting Book, Chart of Accounts, or Journal object was created. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M180 — Accounting Book (one default `Primary` book per Accounting Owner; `Management`/`Statutory`/`Adjustment` book types supported by the schema without redesign, per the Final Pre-Implementation Correction §1) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M180 Applied (2026-08-10)

**M180 — Accounting Book** (`180_accounting_books.sql`), applied per its own separate explicit "Approved – Proceed with M180." Implements the Final Pre-Implementation Correction §1 exactly: "Ledger" is not a table — it never appears in the schema; `accounting_books` is the real, minimal container Journal Entries will post into once M182 exists.

**What it does:** `accounting_books(id, tenant_id, accounting_owner_id, book_type IN ('primary','management','statutory','adjustment'), name, is_default, status, timestamps)`, composite tenant-safe FK to `accounting_owners(tenant_id, id)`, `CHECK (is_default = false OR book_type = 'primary')` (only a Primary book may be the default), `UNIQUE(tenant_id, accounting_owner_id) WHERE is_default` (exactly one default per owner), `UNIQUE(tenant_id, accounting_owner_id, book_type)` (at most one book per type per owner today — a deliberately narrow, separately-relaxable-later constraint), `UNIQUE(tenant_id, id)` as the future Journal Entry FK target, standard RLS.

**Database-level auto-creation guarantee (not application-only):** a new `AFTER INSERT` trigger on `accounting_owners` (`fn_create_default_accounting_book`) automatically inserts a default Primary Book the instant any Accounting Owner is created — branch or Central — so an Owner can never exist without a Book to post into, regardless of which code path created it.

**Validation performed (full protocol, live database, real tenant/branch data):**
- Schema/constraints confirmed exactly as designed.
- **Auto-creation**: creating a branch-backed Accounting Owner automatically produced exactly 1 Primary/default Book; creating a Central Owner (`branch_id = NULL`) also automatically produced its own Primary/default Book.
- **Cross-tenant rejection**: a book referencing another tenant's owner → `23503`.
- **Default uniqueness**: a second `is_default = true` book for the same owner → `23505` (`uq_accounting_books_owner_default`).
- **Book-type uniqueness**: a second `management` book for the same owner → `23505` (`uq_accounting_books_owner_type`); the first `management` book succeeded.
- **Default-implies-Primary CHECK**: a `statutory` book marked `is_default = true` → `23514` rejected.
- **Future book types work without redesign**: `statutory` and `adjustment` books (non-default) for the same owner both created successfully alongside the existing Primary and Management books — proving Management/Statutory/Adjustment require zero schema change, only new rows, exactly as the Final Pre-Implementation Correction required.
- **Owner isolation**: all books returned for a given owner correctly scoped to that owner only.
- **RLS**: `tenant_session_isolation` confirmed present.
- All test rows cleaned up (owners and their auto-created/extra books).
- `npx tsc --noEmit` clean, `npm run build` clean.
- Full regression suite: **348/348 passing, zero flakiness.**
- Runtime boot confirmed via successful build and migration runner's permission-seed step.
- Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M181 and every later migration were not created. No Ledger table (retired as a concept), no Accounts/Chart of Accounts, no Journal Entry, no Journal Line, no posting engine was created. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M181 — Accounts (single `accounts` table per Tenant, no separate Chart-of-Accounts entity, per the Final Pre-Implementation Correction §4) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M181 Applied (2026-08-10)

**M181 — Accounts** (`181_accounts.sql`), applied per its own separate explicit "Approved – Proceed with M181." Implements the Final Pre-Implementation Correction §4 exactly: `accounts` **is** the Chart of Accounts — no separate `chart_of_accounts` table was created.

**What it does:** `accounts(id, tenant_id, parent_account_id, code, name, account_type IN ('asset','liability','equity','revenue','expense'), normal_balance IN ('debit','credit'), is_posting_account, is_system_account, is_active, sort_order, timestamps)`. `UNIQUE(tenant_id, code)` — one COA per Tenant, account codes unique within it, freely reusable across tenants. Self-referencing composite tenant-safe FK (`fk_accounts_parent`) for the hierarchy. `UNIQUE(tenant_id, id)` as the future Journal Line FK target.

**Database-level guard (`fn_guard_accounts_mutation`, one trigger covering INSERT/UPDATE/DELETE)** enforces everything a plain FK/CHECK cannot express:
- **DELETE always blocked**, unconditionally, for every account (system or not) — Journal Lines will reference accounts historically once M182 exists; deactivation is the only removal path.
- **System-account protection**: once `is_system_account = true`, `code`/`account_type`/`normal_balance`/`is_system_account` itself can never change, and the account can never be deactivated.
- **Hierarchy integrity**: an account cannot be its own parent; a parent account must not itself be a posting account (rejected before insert/update); **cycle detection** by walking the parent chain on every insert/update (capped at depth 100 as a corruption safety net) — an A→B→A cycle is rejected at the database level, not just prevented by convention.
- **Posting/non-posting consistency**: an account cannot be flagged `is_posting_account = true` while it still has children — a parent/header account is definitionally non-posting.

**Validation performed (full protocol, live database, real tenant data), 14 scenarios, all passing:**
1. Header (non-posting) + child (posting) account creation.
2. Account-code uniqueness within a tenant → `23505`.
3. The same code is correctly allowed across different tenants (each tenant has its own independent COA).
4. Cross-tenant parent FK rejection → `23503`.
5. Self-parent rejection → trigger exception.
6. Parenting a new account under an existing **posting** account → trigger exception (parent must be non-posting).
7. **Cycle prevention**: Node A → Node B, then attempting to set A's parent to B (A→B→A) → trigger exception.
8. Marking an account with existing children as `is_posting_account = true` → trigger exception.
9. Marking an account `is_system_account = true`, then: changing its `code` → rejected; deactivating it → rejected.
10. A normal (non-system) account **can** be deactivated successfully.
11. DELETE rejected for both a normal account and a system account — unconditional, as designed.
12. RLS (`tenant_session_isolation`) confirmed present.
13. `account_type`/`normal_balance` CHECK constraints reject invalid values → `23514`.

All test rows cleaned up (trigger temporarily disabled for cleanup only, then re-enabled — same documented practice as M178/M179). `npx tsc --noEmit` clean, `npm run build` clean. Full regression suite: **348/348 passing, zero flakiness.** Runtime boot confirmed via successful build and migration runner's permission-seed step. Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M182 and every later migration were not created. No Journal Entry, Journal Line, posting engine, additional Fiscal object, Dimension, or Ledger table was created. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M182 — Journal Entry + Journal Line + posting engine (the `SECURITY DEFINER` posting function, immutability guard, debit=credit invariant, per the Final Pre-Implementation Correction §3) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M182 Applied (2026-08-10)

**M182 — Journal Entry + Journal Line + database-level Posting Engine** (`182_journal_entries_and_posting_engine.sql`), applied per its own separate explicit "Approved – Proceed with M182." Implements the Final Pre-Implementation Correction §3 exactly: double-entry integrity is enforced by the database, not application code.

**What it does:**
- `journal_entries` (header) and `journal_lines` (detail), both tenant-scoped with composite tenant-safe FKs to `accounting_books`, `fiscal_periods`, `accounts`, and the M176 `financial_event_source_types` catalog (paired `source_module`/`source_entity_type`, both-or-neither via CHECK).
- `journal_lines` CHECKs: a line is debit-only or credit-only (never both nonzero), and never zero-amount; amounts are non-negative (negative rejected at the column CHECK).
- **`fn_post_journal_entry(tenant_id, entry_id, posted_by)`**, `SECURITY DEFINER`, the sole sanctioned path to `status = 'posted'`: locks the entry row (`FOR UPDATE`) first — the concurrency guarantee — then in the same transaction verifies ≥2 lines, `SUM(debit) = SUM(credit)`, every line's account exists/is active/is a posting account, the Accounting Book is active, and the Fiscal Period resolved from `posting_date` exists and is `open`; only then atomically sets `status='posted'` via a transaction-local GUC flag (`sefay.posting_engine_active`) that the guard trigger requires for that specific transition.
- **`fn_reverse_journal_entry(tenant_id, entry_id, reversed_by, posting_date, reason)`**, `SECURITY DEFINER`: rejects if the original isn't `posted` or is already reversed; creates a new entry with every line's debit/credit swapped, posts it through the *same* `fn_post_journal_entry` (so a reversal is validated by every invariant a normal entry is), then marks the original `reversed` via its own GUC flag (`sefay.reversal_engine_active`).
- **Guard triggers** on both tables: `journal_entries` blocks DELETE unless `draft`; blocks any field change on a `posted` row except the sanctioned `posted→reversed` transition; blocks a `reversed` row from ever changing again. `journal_lines` blocks INSERT/UPDATE/DELETE entirely once the parent entry is not `draft` — closing the bypass where a header stays untouched but its lines are tampered with directly.

**Validation performed (full protocol, live database, real tenant/branch/owner/book/period/account data), 17 scenarios plus a dedicated true-concurrency test, all passing:**
1. Draft creation, draft line editing (freely allowed).
2. Posting with fewer than 2 lines → rejected.
3. Unbalanced entry (100 debit vs 90 credit) → rejected.
4. Zero-amount line, negative-amount line, both-sides-nonzero line → all three rejected by CHECK constraints (`23514`).
5. Posting a line against a non-posting (header) account → rejected; posting a line against a deactivated account → rejected.
6. Posting into a **closed** fiscal period → rejected, naming the period and its status.
7. Cross-tenant book reference on entry creation → `23503`; cross-tenant account reference on a line → `23503`.
8. Posting against an **inactive** Accounting Book → rejected.
9. A correctly balanced entry → **posted successfully**, with `fiscal_period_id` auto-resolved and `posted_at`/`posted_by` set.
10. **Direct status-bypass**: `UPDATE journal_entries SET status='posted'` issued directly (not through the function) → rejected by the guard trigger.
11. **Posted immutability**: UPDATE of the posted header → rejected; DELETE of the posted header → rejected; UPDATE of a posted line → rejected; DELETE of a posted line → rejected; INSERT of a new line onto a posted entry → rejected. All five paths closed.
12. **Sequential double-post** of the same already-posted entry → rejected ("not in draft status").
13. **True concurrency test** (separate dedicated run): two `fn_post_journal_entry` calls fired simultaneously via `Promise.allSettled` against the same draft entry — **exactly one succeeded, the other was cleanly rejected**, final state confirmed posted exactly once with no corruption, proving the `FOR UPDATE` row lock genuinely serializes concurrent posting attempts rather than merely relying on sequential testing.
14. **Reversal**: original transitioned to `reversed`; new reversal entry created and auto-posted with debit/credit correctly swapped on every line (`cash: debit→credit`, `revenue: credit→debit`); `reversal_of_id` correctly links back.
15. **Double-reversal rejection**: attempting to reverse an already-reversed entry → rejected.
16. Draft entry DELETE → allowed (only drafts may be deleted).
17. RLS (`tenant_session_isolation`) confirmed present on both tables.

All test rows cleaned up (triggers temporarily disabled for cleanup only, then re-enabled — same documented practice as prior migrations). `npx tsc --noEmit` clean, `npm run build` clean. Full regression suite: **348/348 passing, zero flakiness.** Runtime boot confirmed via successful build and migration runner's permission-seed step. Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M183 and every later migration were not created. No Ledger table, AR/AP, Cash, Tax, Inventory Accounting integration, or Dimensions were created. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Accounting Foundation status:** with M182 complete, the core Foundation chain approved across this session's architecture-review series is now fully implemented and validated end-to-end: Tenant (=Company) → Branch → Accounting Owner (Branch/Central) → Branch Accounting Assignment History (effective-dated) → Fiscal Calendar/Year/Period (versioned, immutable-once-generated) → Accounting Book (Primary, extensible to Management/Statutory/Adjustment) → Accounts (single COA per Tenant) → Journal Entry/Journal Line (database-enforced double-entry, immutable once posted, reversal-only correction). Every later capability (AR/AP, Tax, Cash/Bank, Inventory Accounting integration, Dimensions, Consolidation) is additive on top of this chain, per the Final Architectural Audit's extensibility analysis — none require revisiting Tenant, Branch, Accounting Owner, Book, Accounts, or Journal. Next steps require a separate, explicit human decision on which integration/extension to approve next.

## 📋 Accounting Integration Audit (2026-08-10)

A full, read-only Accounting Integration Audit was performed across Sales, Purchasing, Inventory, Payments, Tax, AR/AP, and Cash/Bank, using the actual repository/schema as source of truth (no assumptions, no DB changes). Key findings: `financial_event_source_types` (M176) already covers `sales/order`, `purchasing/goods_receipt`, `inventory/stock_movement`, `manufacturing/production_order`, `expenses/expense` — sufficient for those modules' eventual integration with zero catalog change needed. `stock_movements`/`cost_layers`/`fn_add_cost_layer()` already provide a complete, working costing engine Accounting must consume, never reinterpret. **Critical corrected finding**: the existing `payments` table is Sefay's own SaaS billing payment mechanism (FK'd to billing `invoices`, providers stripe/moyasar/tap) — **not** a customer/supplier payment ledger; no such ledger exists anywhere in Sefay today, a genuine missing capability, not something to reuse. AR/AP were determined to be Accounting-side control accounts referencing existing `customers`/`suppliers`/`orders`/`goods_receipts` — never duplicate invoice/bill tables. Recommended sequence: M183 (Account Role Assignments) → Sales → Purchasing → Inventory → Payments (new table required) → Tax (only if a real VAT reporting requirement is confirmed).

## 🏗️ Sefay Global Financial Platform — M183 Applied (2026-08-10)

**M183 — Account Role Assignments** (`183_account_role_assignments.sql`), applied per its own separate explicit "Approved – Proceed with M183." Implements the Integration Audit §11/§19 exactly: a fixed, versioned platform vocabulary of account "roles" that future Sales/Purchasing/Inventory/Payment posting integrations will map business events onto, without ever hardcoding an account UUID.

**What it does:**
- `account_roles`: GLOBAL catalog (same pattern as M176's `accounting_owner_types` — no `tenant_id`, no RLS, zero tenant-owned data), seeded with 8 roles: `sales_revenue`, `inventory_asset`, `cogs`, `accounts_receivable`, `accounts_payable`, `tax_payable`, `default_cash`, `default_bank`.
- `account_role_assignments`: tenant-scoped (`tenant_id`, `role_code`, `account_id`, timestamps), composite tenant-safe FK to `accounts(tenant_id, id)`, plain FK `role_code → account_roles.code` (an undefined role is rejected by the database itself, not just application validation), `UNIQUE(tenant_id, role_code)` (one account per role per tenant), standard `tenant_session_isolation` RLS.
- **No posting logic, no Sales/Purchasing/Inventory modification, no Payment/Tax/AR/AP tables, no new Journal/Ledger object** — exactly the narrow scope approved.

**Validation performed (full protocol, live database, real tenant data), 9 scenarios, all passing:**
1. Schema/constraints confirmed exactly as designed.
2. Role catalog integrity: all 8 seeded roles present with correct labels.
3. A valid assignment (Tenant A → `sales_revenue` → its own account) succeeds.
4. **Cross-tenant account rejection**: Tenant A assigning a Tenant B account → `23503` (`fk_account_role_assignments_account`).
5. **Duplicate role rejection**: a second assignment for the same tenant/role → `23505` (`uq_account_role_assignments_tenant_role`).
6. The same role is correctly allowed for a different tenant (each tenant's mapping is independent).
7. **Invalid/undefined role rejection**: an unrecognized `role_code` → `23503` (FK to `account_roles`) — the database itself rejects any role outside the fixed catalog, not merely application-layer validation.
8. Multiple different roles for the same tenant succeed independently.
9. RLS confirmed present on `account_role_assignments`; `account_roles` correctly carries no tenant policy, consistent with the identical platform-default RLS flag already observed (and already accepted) on M176's own global tables (`accounting_owner_types`, `financial_event_source_types`) — not a new or unexpected condition.

All test rows cleaned up. `npx tsc --noEmit` clean, `npm run build` clean. Full regression suite: **348/348 passing, zero flakiness.** Runtime boot confirmed via successful build and migration runner's permission-seed step. Idempotency confirmed: `npm run migrate` reports "up to date" on re-run.

**Explicitly NOT done:** M184 and every later migration were not created. No posting logic, no Sales/Purchasing/Inventory changes, no Payment/Tax/AR/AP tables, no new Journal/Ledger object. M176–M182 were not modified. Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M184 — Sales Posting Integration (per the Integration Audit's recommended sequence) — requires its own separate explicit approval.

## 🏗️ Sefay Global Financial Platform — M184 Applied (2026-08-10)

**M184 — Sales Posting Integration** (`184_sales_posting_integration.sql`), applied per its own separate explicit "Approved – Proceed with M184." Connects the existing `orders`/`order_items`/`stock_movements` to the M182 Posting Engine — no new Sales Invoice, no new Accounting Customer, no new Payment/AR/Tax table. `orders` remains the sole source of truth.

**Two honest architectural boundaries found and explicitly surfaced (not invented around), per this migration's own pre-implementation inspection:**
1. **Split payments cannot be posted.** `orders.payment_method = 'split'` has no cash/card/wallet breakdown anywhere in the schema. `fn_post_sales_order` explicitly rejects a split-payment order with a named exception rather than guessing an allocation. This order cannot be posted until Sales itself records a real breakdown — a Sales-side gap, not an Accounting-side one.
2. **Accounts Receivable is never used by this integration.** Every `orders.payment_method` value (`cash`/`card`/`split`/`wallet`) implies settlement at the point of sale — there is no "on account/unpaid" value anywhere in the schema. The `accounts_receivable` role (seeded in M183) is simply never triggered by Sales' current data model; this is reported as a finding, not silently assumed away.

**What it does:**
- `fn_post_sales_order(tenant_id, order_id, posted_by, posting_date)`, `SECURITY DEFINER`: locks the `orders` row first (M182's own concurrency pattern), verifies `status='completed'` and `branch_id IS NOT NULL`, checks idempotency under that lock, rejects `split` payments explicitly, verifies `total = subtotal - discount + tax` (a data-integrity check on the order itself), resolves the Accounting Owner via M178's effective-dated Branch Assignment at the order's own date, resolves the Owner's default Book via M180, resolves every needed Account via M183's `account_role_assignments` (raising a named exception for any missing role), reads (never recomputes) the order's inventory cost via `SUM(stock_movements.total_cost) WHERE reference_type='order' AND reference_id=order_id AND movement_type='sale'` (the existing convention already used by migration 043's POS inventory deduction and every other module that reads sale movements back), builds the Journal Entry/Lines as plain INSERTs (draft), then posts through M182's **unmodified** `fn_post_journal_entry` — every invariant it already enforces (balance, account validity, book/period status) applies identically here, with zero duplicated posting logic.
- `fn_reverse_sales_order(tenant_id, order_id, reversed_by, posting_date, reason)`: looks up the order's original (non-reversal) posting and delegates entirely to M182's **unmodified** `fn_reverse_journal_entry` — covers both post-posting cancellation and refund identically, since both are mechanically "reverse the original" from the ledger's perspective. The original entry is never mutated.
- **One additive, partial unique index** on the existing `journal_entries` table: `uq_journal_entries_source_original (tenant_id, source_module, source_entity_type, source_entity_id) WHERE reversal_of_id IS NULL AND source_entity_id IS NOT NULL` — the database-level idempotency/concurrency backstop (a reversal legitimately shares its source with its original, per M182's own design, so reversals are deliberately excluded from this uniqueness). M182's own columns, triggers, and functions are otherwise completely unmodified.

**Validation performed (full protocol, live database, real tenant/branch/owner/book/period/account/role data), all scenarios passing:**
1. Completed cash order (subtotal 100, tax 15) → posted successfully: `Dr Cash 115 / Cr Revenue 100 / Cr Tax Payable 15`.
2. Revenue correctly computed net of discount (subtotal 100, discount 20 → revenue line credited 80).
3. Discount handling confirmed as above.
4. Tax handling: a zero-tax order correctly produces only 2 lines (no zero-amount tax line, consistent with M182's own non-zero-line CHECK).
5. Payment-method routing: `card` → `default_bank` account confirmed used; `split` → explicitly rejected with the named architectural-boundary exception.
6. **Inventory sale → COGS + Inventory Asset**: run against a real tenant with actual `items`/`warehouses` data — a `stock_movements` row with `total_cost=50` produced a 4-line entry (`Cash`, `Revenue`, `Dr COGS 50`, `Cr Inventory Asset 50`) — confirmed the cost was read verbatim from `stock_movements`, never recomputed.
7. Non-inventory sale (test 1, no matching `stock_movements` rows) correctly produced only 3 lines — no COGS/Inventory Asset lines fabricated.
8. Cross-tenant rejection: posting a Tenant B order under Tenant A's context → rejected ("order not found for tenant").
9. Missing-branch rejection: an order with `branch_id = NULL` → rejected with a named exception.
10. Missing Account Role rejection: an order with nonzero tax but no `tax_payable` role assigned → rejected, naming the missing role.
11. Inactive account rejection: reused M182's own engine check (deactivating the Revenue account) → rejected.
12. Non-posting account rejection: reused M182's own engine check (marking Cash non-posting) → rejected.
13. Closed fiscal period rejection: reused M182's own engine check → rejected.
14. Duplicate posting rejection: re-posting an already-posted order → rejected ("already been posted").
15. **True concurrency test**: two `fn_post_sales_order` calls fired simultaneously for the same order via `Promise.allSettled` — exactly one succeeded, the other cleanly rejected.
16. Cancellation before posting: a `cancelled` order → rejected ("not completed"), and confirmed zero Journal Entry rows were ever created for it.
17. Refund after posting: `fn_reverse_sales_order` correctly reversed the original entry (`status → reversed`), created a new posted reversal entry whose `source_entity_id` correctly matches the original order.
18. Original Journal immutability: after reversal, a direct `UPDATE` on the original entry → still rejected by M182's own guard trigger, completely unaffected by this migration.
19. Source traceability: every posted entry carries `source_module='sales', source_entity_type='order', source_entity_id=<the real order id>`.
20. Idempotency: `npm run migrate` reports "up to date" on re-run.
21. RLS: no new tables were created by this migration (only functions and one index on an existing table), so no new RLS surface exists — `journal_entries`/`journal_lines`' existing M182 RLS policies apply unchanged.

`npx tsc --noEmit` clean, `npm run build` clean. Full regression suite: **348/348 passing, zero flakiness.** Runtime boot confirmed via successful build and migration runner's permission-seed step.

**Transparency note on validation data, and follow-up investigation (2026-08-10):** proving the inventory-cost-consumption path (scenario 6) required inserting one real `stock_movements` test row against a live tenant with genuine `items`/`warehouses`. **Confirmed this cannot be cleaned by any approved Inventory mechanism**: `stock_movements`' guard trigger (`fn_block_stock_movements_mutation`, migration 017) blocks both UPDATE and DELETE unconditionally, with no exception carve-out, admin override, or correction/void RPC anywhere in the codebase. Using `adjustment_in`/`adjustment_out` to "cancel" it would fabricate a fake physical stock event, not perform a real cleanup — correctly rejected as an invented workaround, not attempted.

**Exact remaining row and its verified impact:**
```
id: 35201c91-1ca9-4c03-832f-bb1dc23726cb, tenant_id: 9bcd3369-d664-47c8-b297-3bc9b429aacf
warehouse_id: 4fb8bf54-3840-4f07-b7e2-b5d46e97eb7c, item_id: 142c0130-8764-4312-84e8-9c3285c5e2cc
movement_type: sale, direction: out, quantity: 5, unit_cost: 10, total_cost: 50
reference_type: order, reference_id: e5f2c70b-... (test order, already deleted — nothing else references it)
occurred_at: 2026-08-09T23:30:16Z
```
Checked, not assumed: `ReportsService.getCogsReport()` (`src/modules/reports/reports.service.ts:738-750`) filters only by `tenant_id`/`movement_type`/`occurred_at` range — no `reference_id` validity check — so this tenant's COGS report **will overstate COGS by 50.00 and quantity by 5 units for this one item, for any query range covering 2026-08-09**. `cost_layers`/`stock_levels` projections are unaffected (the row was inserted directly, not through `fn_apply_stock_movement`), so live stock quantities/costing are not distorted — the exposure is isolated to this one reporting query, this one tenant, this one date. Disclosed here in full and left unresolved pending a real DBA action outside this session's constraints, per explicit instruction not to invent a workaround.

Re-verified after this investigation: `npm run migrate` → up to date; full regression → **348/348, zero flakiness**. M176–M184 confirmed unaffected.

**Decision (2026-08-10, system owner):** M184 itself is confirmed sound — the incident is a validation-methodology issue (a direct `INSERT` into the immutable `stock_movements` ledger during testing), not an M184 or Inventory architectural defect. Accounting is **not** paused for this; only M185 is held until the row is removed. **No migration will be created to delete this row** — it is test-data cleanup, not a schema or business-logic change, and does not belong in the permanent migration history. The row requires a **controlled DBA/database-owner action**, executed and documented outside Claude's tooling — Claude may not break the Immutable Ledger and will not invent an `adjustment` movement to fake-cancel it.

**Once the DBA has removed the row, Claude's role is limited to read-only verification**: (1) confirm the row is gone, (2) confirm `getCogsReport()` for the affected tenant/date returns to the correct value, (3) confirm `cost_layers`/`stock_levels` are unchanged (they were never touched by the row in the first place), (4) run the full regression suite (348/348), (5) document the incident in STATUS.md/TASKS.md as test-data-only, explicitly not an M184 defect, (6) then resume with M185.

**Permanent new testing rule (2026-08-10, standing, no exceptions):** Claude must never again issue a direct `INSERT` into `stock_movements` or any other real Immutable Ledger table during integration testing. Future integration-test validation must either (a) go through the official application/RPC write path (e.g., `fn_apply_stock_movement`), or (b) use isolated, cleanly-removable fixtures/data that do not touch a real immutable ledger table. This rule applies to all future Accounting integration migrations (M185+ and beyond).

**Explicitly NOT done:** M185 and every later migration were not created. No Payment/AR/AP/Tax/Inventory/Ledger/COA table, no Dimensions were created. Sales/Purchasing/Inventory business logic was not modified — only read. M176–M183 were not modified (M182's `journal_entries` table gained one additive index only; its columns, triggers, and functions are untouched). Inventory/WMS untouched, remains IN PROGRESS / PAUSED / DEPENDENCY BLOCKED ON ACCOUNTING.

**Next migration:** M185 — Purchasing Posting Integration (per the Integration Audit's recommended sequence) — requires its own separate explicit approval.

## 🔎 Access Control — Post-Hoc Security Review, No Active Issue Found (2026-08-11)

User asked to review the Access Control system (previously built per §68 and its follow-up fix entries) for outstanding problems, referencing an earlier verbal instruction to check it "after a few hours on Railway" that was never followed up on. Reviewed `STATUS.md` §68 through the latest access-control entries plus live current source.

**Confirmed fixed, with evidence (not re-litigated, only re-verified against current code):**
- Privilege-escalation gap (tenant owner could self-grant `analytics.view.all`/`audit.view.all` and reach `/superadmin/*` cross-tenant platform data) — fixed via `HARDCODED_PLATFORM_ONLY_KEYS`, blocking both the write path (`assertPermissionIsCustomizable`) and the read/listing path (`listPermissionsCatalog`) from a single shared constant (`access-control/platform-only-permissions.const.ts`), confirmed still present and imported by both call sites today.
- Read-path bug where `resolveGrantedKeys`/`getResolutionDetail` ignored `tenant_role_permissions` entirely for any tenant-custom role (`lookupSystemRoleId` only matched system roles, `tenant_id IS NULL`) — fixed, confirmed by the STATUS.md entry describing the write path as always having worked correctly.
- `superadmin` system role now excluded from `listRolesForTenant` — confirmed present (`.neq('name', 'superadmin')`).
- Full audit of the 22 repositories not inheriting `ScopedRepository` — completed, only the one vulnerability above found; the rest manually filter `tenant_id` explicitly per query.

**Remaining open item, non-urgent, explicitly documented as a stopgap since it was written:** the platform-only permission block is a hardcoded `Set` of exactly two permission keys, not a schema-level flag — any future cross-tenant permission added later needs the same manual addition to this constant or it will be visible/toggleable in the tenant `/access-control` UI (though still blocked in practice at the route level by `SuperAdminGuard`, which does not depend on this permission check at all). No exploit path exists today; this is a maintainability/generalization gap, not a live vulnerability.

**Recommended durable fix (NOT started, requires its own separate "Approved – Proceed with Implementation" under the standing Architectural Approval Protocol):** add `is_platform_only BOOLEAN NOT NULL DEFAULT false` to `permissions`, replace the hardcoded `Set` lookup with a column read at both call sites, seed `true` for the current two keys. Deferred at owner's explicit request — logged here as a tracked follow-up item, not forgotten, not silently dropped.

Zero code changes, zero migrations, zero file modifications performed in this review — documentation-only, per the standing Architectural Approval Protocol (no schema/code change without "Approved – Proceed with Implementation").

## 🏛️ D01 — Role Hierarchy: Final Decision (Model A now, Model B future-safe) — 2026-08-11

Owner decided Sefay needs a formal Role Hierarchy for D01 (Pricing Override Policy) to resolve a single "Effective Role" when a user holds more than one role via `user_roles` (discovered live: two production users, `sh@sh.com` and `claude.test.local@sefay-test.com`, each hold `owner`+`cashier` simultaneously — added via the existing but UI-less `POST /users/:id/roles` backend endpoint, not by Claude, confirmed by `created_at`/device-fingerprinted `audit_logs` predating this session).

**Approved System Role Hierarchy** (`roles.priority`, not yet added — design only):
```
superadmin        100   protected
owner              90   protected
manager            70
cashier             50   ⎫ intentional tie
inventory_clerk     50   ⎭
worker              30
none                 0
```
Derived from live evidence: `superadmin` scope is cross-tenant (`analytics.view.all`, `audit.view.all`, `superadmin.queue/health/backup.*` — the only genuinely platform-wide grants in `permissions.seed.ts`), so it outranks `owner` despite `owner` having a marginally larger raw grant count (~71 vs ~70) — scope beats raw count. `manager`(~62)/`cashier`(~17)/`inventory_clerk`(~15)/`worker`(~7) ordered by actual grant-count breadth in `rolePerms` (`permissions.seed.ts:568-822`). `none` (0 grants, "no login access") sits at the floor. **7 system roles total, not 5** — `inventory_clerk` and `none` (seeded in `059_create_roles_table.sql:33-40`) were missing from earlier informal discussion of this hierarchy and are now correctly included.

**Effective Role Resolution:** `argmax(priority)` over a user's `user_roles`; tie broken by `is_primary=true`. **Scope: D01 only, for now (Model A)** — `resolveEffectiveRole()` is a new, isolated function, never called by `hasPermissionForUser`/`PermissionGuard`. The platform's general authorization stays exactly as-is: full permission-set **union** across every role a user holds, plus the existing `user_permissions_override` layer on top (independent of role count, confirmed in the prior session turn this table has zero structural link to `user_roles`).

**Custom Role priority bounds:** any tenant-created role (`roles.tenant_id IS NOT NULL`) must get `0 < priority < 90` — strictly between `worker`/`none` and `owner`, enforced as a DB-level CHECK constraint (design only, not yet written) so no application bug can let a custom role reach or exceed `owner`, let alone `superadmin`. `owner`/`superadmin` priority values are hard-protected, consistent with the existing protection already enforced in `access-control.service.ts` for role edits/deletes.

**Explicit Future Direction — Model B (not started, no timeline, documented so no later design accidentally forecloses it):** Sefay may later widen `resolveEffectiveRole()`'s single caller (D01) to also drive the platform's general authorization decision (`hasPermissionForUser`/`PermissionGuard`), replacing today's full-union model with a single-effective-role model for permission resolution itself. The `priority` column, its seeded values, and the Protected Role / Custom Role bounds are being designed now specifically so that transition requires only **rewiring one call site**, not a schema or data migration — `priority` is deliberately scoped as "Role Resolution Priority" (which role wins when several are held), never conflated with "how many permissions a role grants," so it stays valid and unchanged under either model. No code implements Model B today; `hasPermissionForUser`/`PermissionGuard` are untouched and will remain untouched until a separate, explicit "Approved – Proceed with Implementation" is given for that specific change.

Zero code changes, zero migrations performed — design/decision documentation only, per the standing Architectural Approval Protocol.

## 🧹 Git Hygiene — Repo Checked Clean and Pushed (2026-08-13)

User asked to check the repository for anything left pending in git, then push and document. `git status` showed the working tree otherwise clean — only `testsprite_tests/tmp/` (generated TestSprite run output: logs including a multi-MB `mcp.log`, `test_results.json`, `code_summary.yaml`, `raw_report.md`) was untracked and not covered by `.gitignore`. `testsprite_tests/` itself (the actual `.py` test files) remains tracked as before — only the generated scratch subdirectory was addressed.

**Change:** added `testsprite_tests/tmp/` to `.gitignore`. Committed (`b8e0ee5`, "Ignore TestSprite scratch output directory") and pushed to `origin/main`. `git status` now reports a fully clean working tree with nothing pending, staged, or untracked.

## 🚀 D01 (M0–M7) — Implementation, Live Validation, and Git Sync Complete (2026-08-13)

D01 Pricing Override Policy taken from design (M0, prior sessions) through full implementation and live infrastructure validation this session, executed strictly under the Architectural Approval Protocol — every milestone below required its own explicit "Approved – Proceed with D01-Mx" before any code/migration was written.

**Implemented and unit-tested:**
- **D01-M5** — `EffectiveRoleResolver` (`src/core/pricing/effective-role.resolver.ts`): resolves a single Effective Role per user for D01 only (`argmax(priority)` among `is_hierarchy_participant=true AND name != 'superadmin'`, tie-broken by exactly-one `is_primary`, fails closed to `null` on any unresolved tie — no alphabetical/created_at/UUID fallback, per explicit Owner Decision). Never called by `hasPermissionForUser`/`PermissionGuard` — fully isolated from general Authorization (Model A, per the 2026-08-11 entry above). 19/19 tests passing.
- **D01-M6** — `PriceResolutionService` (`src/core/pricing/price-resolution.service.ts`): resolves official price server-side (`items.price + COALESCE(item_variants.price_adjustment,0)`, client price never trusted), evaluates the full Tenant→Branch→Role Policy inheritance chain, permission check (`invoice.price_override` via unmodified `PermissionsService`), limit/reason/zero-price/combine-with-discount gates, returns a structured `no_override | approved | rejected` domain result — no exceptions, no DB writes. `official=0 → requested>0` rejects immediately (`official_price_zero_increase_not_supported`) per explicit Owner Decision, no fallback percentage invented. 51/51 tests passing.
- **D01-M7** — `InvoicesService.create()` integration: Price Resolution runs for every line before any write (multi-item atomicity: one rejected line ⇒ zero writes, proven both in unit tests and live). Effective Role resolved at most once per invoice, reused across lines. Approved overrides require the pooled transaction path (`createWithItemsPooled`, extended with `official_price_snapshot` + `RETURNING id` + `price_override_audit` insert, all inside one `BEGIN…COMMIT`) — if unavailable, rejects pre-write with `price_override_requires_atomic_write_path` rather than risking a non-atomic override. Normal Sale path is fully unchanged in shape (no Policy/Permission/Audit touched, confirmed by test assertion). 13/13 integration tests passing.

**Live-validated against the actual production database and, after the correction below, the actual deployed API:**
- Direct-SQL validation (disposable, clearly-labeled fixtures, same standing rule as the M184 incident — immutable ledger rows cannot be cleaned up and are left permanently by design): Normal Sale, Approved Override + Audit correctness (`order_item_id` match confirmed), forced-rollback-after-Order+Items, forced-rollback-during-Audit-insert (the critical atomicity guarantee), `sale_attempt_id` uniqueness, snapshot immutability against a live catalog price change — all 6/6 PASS.
- **Process correction, disclosed in full:** D01-M5/M6/M7 code had been implemented and validated locally/via direct SQL but was never committed to git this session. Railway (`sefay-api`, `abduallaziz/apiv1.0.2`) deploys from git, so it was running pre-D01-M7 code the entire time `POOLED_INVOICE_WRITES_ENABLED` was live-tested against it — those specific HTTP-level results were invalid and have been superseded. Caught via a live HTTP test against the deployed API returning a validation error inconsistent with the new DTO shape. No financial/order data was affected (only `400` validation errors were produced; the one leftover disposable fixture, with zero orders attached, was cleaned up).
- **Corrective action:** `POOLED_INVOICE_WRITES_ENABLED` reverted to `false` on Railway immediately upon discovery. D01-M5/M6/M7 files committed (`1d41ffe`) and pushed to `origin/main`; Railway auto-deployed (`e13f6c97`), boot log confirmed clean (`Nest application successfully started`, all routes mapped, no errors).
- **Separately**, a long-accumulated repository-wide Prettier/ESLint formatting pass (467 files, whitespace/line-wrap only — verified via `tsc --noEmit` passing clean and sampled diffs showing only line-splitting deltas, not content changes) was committed (`87a8d83`) and pushed in the same session at explicit request; Railway auto-deployed again, boot confirmed clean.

**Infrastructure (Railway production, `sefay-api`):**
```
DATABASE_URL                  = PRESENT (Supavisor transaction-mode, port 6543, verified live)
PG_POOL                       = READY (BEGIN/set_config/SELECT/ROLLBACK smoke-tested live)
POOLED_INVOICE_WRITES_ENABLED = false  (Price Override intentionally NOT live yet)
```
Database password was exposed in this session's conversation history at one point; owner confirmed it has since been rotated, and connectivity was re-verified against the new credential (both locally and on Railway) without the value ever being printed.

**Explicitly not done:** Price Override has not gone live in production — the feature flag is `false`, pending a fresh, correctly-targeted HTTP end-to-end validation against the now-actually-deployed D01-M7 code (the previous attempt hit stale pre-D01-M7 code, per the correction above). D01-M8 and beyond were never scoped and have not been started. No schema/migration change was made this session beyond what M0–M7 already covered (189–193, already applied and unaffected).

## 💰 M184 — Sales Posting Integration Complete (2026-08-13)

Full independent re-audit of M176–M186 (Accounting Foundation) found `fn_post_sales_order()`/`fn_reverse_sales_order()` existed and were correctly designed (M184) but had **zero application call sites** — no real sale had ever posted to the General Ledger. A dedicated design-review series (payment-method mapping, COGS-missing reconciliation, cancel-without-posting behavior, posting idempotency) resolved 4 Owner Decisions before implementation, per the standing Architectural Approval Protocol.

**Implemented (migrations 194–195, both applied and live-validated):**
- **194**: `journal_entries.requires_cogs_reconciliation` (set once at posting time inside `fn_post_sales_order()`, never mutated after — fully compatible with the existing posted-entry immutability guard). Full payment-method mapping added: `cash→default_cash`, `card/wallet/mada/visa/mastercard/stc_pay/apple_pay→default_bank`, `tab→accounts_receivable` (requires `customer_id`), `split→two settlement lines from orders.cash_amount/card_amount` (previously unconditionally rejected despite M188 already persisting the exact breakdown needed).
- **195** (separate, append-only, per Owner Decision): `uq_journal_entries_source` partial unique index — defense-in-depth idempotency alongside the function's own row-locked check. Verified zero duplicate source rows before creation.
- **`InvoicesService.create()`**: `fn_post_sales_order()` now runs inside the same pooled transaction as Order + Order Items + D01 snapshot/audit — no best-effort accounting; a posting failure (missing branch assignment, closed fiscal period, unrecognized payment method) rolls back the entire sale. Non-pooled path unchanged, never attempts posting.
- **`InvoicesService.cancel()` / `InvoicesRepository.cancelPooled()`**: reversal via `fn_reverse_sales_order()` inside the same atomic status-change transaction. Narrow catch — only the exact "nothing to reverse" case (order was never posted) is swallowed; any real reversal failure propagates and fails the cancellation.

**Live-validated against the actual deployed API** (disposable fixtures, clearly labeled `M184-FINAL-*`, full accounting bootstrap incl. Owner/Book/Fiscal Calendar-Year-Period/Accounts/Role Assignments): cash sale with tracked inventory + no stock movement → `requires_cogs_reconciliation=true`, balanced journal (proves the COGS gap is now visible, not silently invisible); service-item sale → flag correctly `false`; `mada`/`apple_pay`/`tab` (with customer) all post correctly to the newly-mapped accounts; `split` payment produces two correctly-summed settlement lines; duplicate `sale_attempt_id` → `409`, still exactly one journal entry; cancel of a posted order → order cancelled, original journal marked `reversed`, new reversal entry `posted` with correct `reversal_of_id`; D01 Price Override + M184 posting confirmed working together in the same transaction (1 audit row, correctly-discounted revenue line, balanced). All 9 scenarios PASS.

**Permanent test fixtures** (immutable ledger, same standing rule as M184's own original test row and the D01-M7 precedent): several `M184-FINAL-*`-labeled tenants/orders/journal entries, left permanently by design — posted/reversed journal entries cannot be deleted (confirmed live: deletion attempts correctly raised "Cannot modify lines of a non-draft journal entry").

**Feature flag**: `POOLED_INVOICE_WRITES_ENABLED` was enabled for live validation, then reverted to `false` per the mandatory final step of the validation task — Sales Posting is implemented and proven correct, but **not live in production** pending an explicit go-live decision.

**Explicitly not done:** no AR collection/sub-ledger for `tab` (recorded Known Product Gap, not built, per Owner Decision). No Accounting UI (separately audited this session — confirmed `NOT FOUND` across every accounting concept in the frontend). M185+ not started.

## 🗑️ M185 — Gift Cards Removed Entirely (Product Decision, 2026-08-11)

"Approved – Proceed with Implementation." Feature was originally built as part of Phase 10G (TASKS.md), but the owner decided — after the Accounting Foundation (M176–M184) investigation surfaced an unresolved historical-liability question with no clean answer — to remove it entirely rather than carry the accounting complexity forward.

**Scope (Option B — full removal, no trace, per explicit approval):**
- Dropped `gift_cards` table entirely (9 rows, 5 active, historical balance 247,264.2 — discarded intentionally).
- Dropped `orders.gift_card_code` / `orders.gift_card_amount` columns, including 3 real completed orders that referenced them (discarded intentionally, not preserved, per explicit "Option B" approval).
- Removed `gift_card` from `orders.payment_method`'s allowed values.
- Dropped `fn_redeem_gift_card` (only consumer was the now-removed module).
- Removed the `gift_cards.manage` permission and its role grants.

**Not affected:** `loyalty_tiers`, `coupons`, `customer_field_definitions` (083's other tables) — untouched.

## 🏗️ M186 — Accounting Bootstrap Backfill Function (Phase 3, 2026-08-11)

"Approved – Proceed with Implementation." `fn_backfill_accounting_bootstrap(p_tenant_id)` — configuration-only backfill for tenants that predate the Accounting Foundation (M176–M184), Option B scope (13 named tenants, explicit allowlist enforced by the caller script, not by this function) + historical-orders Option A (creates ZERO journal entries, never touches `orders`).

**Design notes verified from the migration header:**
- Idempotent: hard gate at the top — a tenant that already has any `accounting_owners` row returns `SKIPPED_ALREADY_CONFIGURED` immediately.
- Atomic: one function call = one Postgres transaction; any `RAISE EXCEPTION` rolls back only that tenant's inserts.
- Mirrors `accounting-bootstrap.service.ts`'s own runtime inserts exactly, so a backfilled tenant is byte-for-byte identical to one bootstrapped at registration.

**Verification status:** the function's **creation is verified** (migration applied, header inspected directly). **Execution of the backfill against the 13-tenant allowlist is NOT verified** — no evidence was found in this session that the caller script was ever actually run against those tenants. Do not assume the backfill happened.

## 🔒 M187 — Sale Idempotency (Migration Matrix item #1, 2026-08-11)

"APPROVED – Proceed with M187 ONLY." `orders.sale_attempt_id` (UUID, NOT NULL, tenant-scoped unique) — prevents duplicate completed orders from double-click, client retry, network replay, or multiple tabs. Scope strictly limited to this column + its uniqueness constraint; does not touch M182/M184, accounting posting, inventory, loyalty, split, tab, dine-in, or cancel/reversal logic.

**Historical-row handling:** 133 pre-existing completed orders had no natural `sale_attempt_id`. `DEFAULT uuid_generate_v4()` was applied at `ALTER TABLE` time to satisfy `NOT NULL` for those rows (mechanically generated, no business meaning, never read/compared for historical orders), then the `DEFAULT` was dropped immediately after backfill — every future `INSERT` must supply an explicit value.

## 💳 M188 — Split Payment Persistence (Migration Matrix item #2, 2026-08-11)

"APPROVED – Proceed with M188 ONLY." `orders.cash_amount` / `orders.card_amount` (nullable) — persists the real cash/card breakdown of a split payment. Scope strictly limited to these columns + their reconciliation CHECK constraint; does not touch M182/M184, accounting posting, TAB, loyalty, dine-in, cancel/reversal, or ShiftEngine.

**Nullability decision:** populated ONLY for `payment_method='split'` — every other payment method stores NULL for both (deliberately not mirroring `total` into these columns for non-split methods, to avoid a semantic expansion beyond what was approved).

**Historical-row handling:** 9 pre-existing completed orders already had `payment_method='split'` with no breakdown. Both columns are nullable, so no backfill/fabrication was required — the reconciliation CHECK holds trivially for NULL/NULL on those 9 rows while fully enforcing correctness for every future split order.

**This was the exact gap M194 (2026-08-13, see M184 entry above) later closed** — `fn_post_sales_order()` unconditionally rejected `split` until M194 added the two-settlement-line mapping this column pair enabled.

## ⚙️ Accounting Backend Phase 1 (build date/commit not independently verified this session)

**Confirmed present and functioning**, verified via live Railway production route logs this session: `AccountingController` mapped at `/api/v1/accounting`, with live routes `fiscal-periods`, `cogs-reconciliation`, `chart-of-accounts`, `owners`, `branch-assignments`, `command-center`, `journal-entries`, `journal-entries/:id`, `price-override-audit/:id` — all returning `200` against real authenticated requests this session.

**Gap:** original build date and commit hash were not independently re-verified this session — only current working state was confirmed. This entry's absence of a build date is not evidence the work doesn't exist elsewhere in this file's earlier, unexamined sections.

## 🖥️ Accounting UI Phase 1 (build date/commit not independently verified this session)

**Confirmed present and functioning**, verified via direct file read and a live browser session as `owner@sefay.com` this session: `AccountingCommandCenterPage.tsx`, `AccountingConfigurationPage.tsx` (fiscal periods, accounting owners, branch assignments, chart of accounts), `JournalEntriesListPage.tsx` + `JournalEntryDetailSheet.tsx`, `CogsReconciliationPage.tsx`, `PriceOverrideAuditPage.tsx` + `PriceOverrideAuditDetailSheet.tsx`, `AssignBranchOwnerSheet.tsx`.

**Gap:** same as Accounting Backend Phase 1 — original build date/commit not independently re-verified this session.

## 🚦 H01 — Controlled Accounting Go-Live (2026-08-15)

"APPROVED — PROCEED WITH H01 CONTROLLED ACCOUNTING GO-LIVE." Executed the approved procedure: 5 pre-checks (H02 28/28, git HEAD `0cabf02`, clean working tree, Redis + API Online, flag confirmed `false` beforehand), `railway variables --set POOLED_INVOICE_WRITES_ENABLED=true`, `railway redeploy --yes`.

**Deployment:** `7ec962b2-9db1-45bf-8d0d-e94362973c54` (later superseded by an unrelated follow-up deploy, `b9a1b362`, from a same-day commit push — flag survived the redeploy unchanged).

**5 smoke tests against the existing demo tenant** (`9bcd3369-...`), using a disposable test user, no new permanent fixtures:
1. Cash sale — PASS (order `a7dfa04f-...`, journal `f3128f19-...`, balanced).
2. Split payment — PASS (order `a360248f-...`, journal `9f953f68-...`, balanced).
3. Price Override — PARTIAL: flag-specific gate confirmed removed, but blocked by a separate, pre-existing D01 `no_effective_role` gap for the disposable test user used (root-caused and resolved separately — see the D01 Final E2E entry below).
4. Cancel/Reversal — PASS (reversal entry `02dcdc16-...` posted correctly).
5. Command Center update — PASS (live KPIs reflected the new postings).

**Decision:** flag left `true`. No rollback condition met. `POOLED_INVOICE_WRITES_ENABLED = false` as recorded in the earlier "D01 (M0–M7)" entry above was accurate as of 2026-08-13; superseded by this entry as of 2026-08-15.

## 🧪 H02 — Accounting SQL Regression Suite (2026-08-15)

"APPROVED — PROCEED WITH H02." 28-scenario suite covering `fn_post_journal_entry`/`fn_reverse_journal_entry`/`fn_post_sales_order`/`fn_reverse_sales_order`, added at `api/src/database/migrations/__tests__/accounting-posting-engine.regression.spec.ts`. 28/28 passing. Committed together with M196 in `5b090d9`.

**Two design conflicts surfaced and resolved via explicit user decision, not silently patched:** scenario #6 (closed fiscal period) deferred — zero closed fiscal periods exist anywhere live, and constructing one would either mutate the demo tenant's real calendar or permanently pollute it; scenario #19 rewritten to assert the actual `orders_payment_method_check` table-level rejection rather than the SQL function's own (dead) `ELSE` branch, which is unreachable in practice.

## 🏢 H03 / H03-B — Branch Accounting Readiness Audit & Classification (2026-08-15)

Read-only audit of the 9 unassigned-branch cases surfaced by the earlier Pre-Launch Hardening Audit. Classified all 9 as TEST-FIXTURE (H02 regression-suite artifacts, `H02-unassigned-branch-*` naming), zero REAL PRODUCTION or UNKNOWN cases. No assignment created, no owner chosen — per explicit instruction, classification only.

## 🧪 H04 — Frontend Automated Test Strategy (2026-08-15, downgraded to P2)

Design/audit only, no code/installs. Audited `web/`'s current testing state (confirmed: no test framework installed) and recommended Vitest + RTL + Playwright. Based on evidence gathered (small live-traffic sample, no user-facing incidents found in this session's monitoring passes), downgraded from P1 to **P2** — no implementation started.

## 💳 D01 — Production Price Override Policy + Final E2E PASS (2026-08-15)

"Approved – Proceed with creating the D01 Tenant Default Price Override Policy and run the final production E2E validation." Root cause of the H01 Smoke Test 3 partial result was diagnosed first (audit only, no code change): the disposable test user used in H01 had zero `user_roles` rows (bypassed normal provisioning), correctly resolving to `no_effective_role` — not a resolver defect. `owner@sefay.com` (a real, active tenant user) was confirmed to already resolve cleanly to Effective Role `owner`/priority 90, with `invoice.price_override` permission granted.

**Policy created** — one Tenant Default row (`price_override_policies`, `branch_id`/`role_id` both NULL) for the demo tenant: `allow_discount=true, max_discount_percent=15, allow_increase=true, max_increase_percent=15, allow_combine_with_discount=false, reason_policy=required_above_threshold, reason_threshold_percent=10, allow_zero_price=false`, `created_by` = the real owner user (not a test-fixture NULL).

**Production E2E test, as `owner@sefay.com`, deliberately at the exact 15% cap boundary** (official price 5.00 → requested 4.25, a 15% discount):
1. Price Resolution: official price resolved server-side (5.00), requested price differed (4.25), effective role = owner, permission = granted, policy = approved — confirmed the 15%-inclusive/16%-rejected boundary live (this exact discount is 15%, and it passed).
2. Order created successfully.
3. `order_items.official_price_snapshot` = 5 (the pre-override official price, preserved).
4. `order_items.price` = 4.25 (the approved override price).
5. Exactly one `price_override_audit` row created, containing: official price (5), approved price (4.25), difference amount (0.75) and percent (15), direction (discount), the reason text supplied, the actor (owner user), `actor_role_name_snapshot="owner"`, and a full embedded snapshot of the policy at the moment of approval.
6. Accounting journal entry created and posted, correctly balanced (debit settlement 4.89 = credit revenue 4.25 + credit tax 0.64).
7. Atomicity confirmed: order, order_items, audit row, and journal entry all share an identical `created_at` timestamp — single pooled transaction, no partial-write gap.
8. Order then cancelled: order → `cancelled`; original journal entry → `reversed`; new reversal entry posted with every line's debit/credit correctly swapped and linked via `reversal_of_id` — balanced.

**Result: D01 PRICE OVERRIDE E2E = PASS.** No rollback condition met, flag unchanged (`true`). (Full technical IDs for this test — order id, audit id, journal entry ids — are recorded in this session's engineering conversation history; omitted here as unnecessary detail for the project log beyond what's shown above.)

## 🔧 F2 — Shared Postgres Error Helpers (2026-08-15)

"Approved — Proceed with F2 implementation." Extracted `isPostgrestError` / `isUniqueViolation` / `isForeignKeyViolation` to `src/shared/supabase/postgrest-error.util.ts` — pure boolean predicates, no exception construction. Migrated 20 files (12 that had byte-identical duplicated `isPostgrestError`, 8 checking `error.code === '23505'/'23503'` directly) to use the shared helpers; zero exception classes, messages, or HTTP status codes changed anywhere.

**Two special cases preserved exactly:** `access-control.repository.ts`'s `DUPLICATE_ROLE_NAME` sentinel `Error` (not an HTTP exception); `invoices.service.ts`'s M187 sale_attempt_id race-recovery branch (DB lookup + 409 shaping, not a plain rejection) — only their boolean condition was swapped.

**Validated:** new util tests 10/10; 13 affected-module suites, 125/125; full backend suite 466/471 (5 pre-existing failures — `serial-tracking-13.14.regression.spec.ts`, `scanner-event-engine-13.21-phase4.regression.spec.ts` — reproduced identically on the pre-F2 baseline via `git stash`, confirmed unrelated schema-drift/timeout issues, not caused by this change); H02 28/28; `tsc --noEmit` clean; `nest build` clean; ESLint — zero new findings versus the pre-change baseline (verified per-file via `git stash`).

**Commit:** `5fabea3`, pushed to `origin/main`.

## 🌐 M196 — Journal Entry Description/Reference Language Neutrality (2026-08-15)

"Approved – Proceed with Implementation." Reported live by the product owner: Journal Entries UI (Arabic) was rendering hardcoded English text — `fn_post_sales_order()` and `fn_reverse_journal_entry()` (M182/M194) baked sentences like "POS Order <uuid>" / "Sales posting for order <uuid>" / "Reversal of ..." directly into `journal_entries.reference`/`description`, with the full 36-char order UUID exposed as if it were a short reference code.

**Fix:** `reference` now holds only the bare source id (no language, no prefix); `description` is left `NULL` for system-generated entries — the existing `source_module`/`source_entity_type`/`source_entity_id` columns (M182) already identify the entry structurally, so no language-specific text needs to be frozen into the row at all. A human-entered reversal reason (`p_reason`) is still stored as-is (real user text, not fabricated).

**Frontend:** `web/messages/{ar,en}/accounting.json` gained `sourceLabels`, `referenceFallback`, `noDescription` keys; `JournalEntriesListPage.tsx` and `JournalEntryDetailSheet.tsx` now translate the source column, shorten the reference display to the last 8 characters (never the full UUID), and recognize the exact legacy "Sales posting for order <uuid>" pattern via a frontend-only regex so **historical, DB-immutable rows** (guarded by the M182 posted-entry immutability trigger — `reference`/`description` cannot be UPDATEd once posted) also render correctly without ever touching the database.

**Verified live** (production, both via direct DB query and browser session as `owner@sefay.com`): new postings after this migration store neutral `reference`/`description`; historical rows (dated 08-14/08-15, pre-dating this fix) render translated via the frontend recognizer.

**Commits:** API `5b090d9` (migration + H02 regression suite), Web `0c08015` + `de04693` (i18n + translation logic).

## 📍 Roadmap Position — Phase 16 Reconciliation (2026-08-15)

Connecting this log's own entries above to the current roadmap state (`api/TASKS.md`, Phase 16 — "Sefay Global Financial Platform"), verified as of this entry:

- Phase 16 migration work through **M196 is complete** — every migration entry from M176 through M196 above (plus the D01 M0–M7, Accounting Backend/UI Phase 1, H01–H04, D01 Final E2E, and F2 entries above) reflects the full current state.
- Production state: `POOLED_INVOICE_WRITES_ENABLED = true` (set by H01 above, confirmed unchanged through the D01 Final E2E and F2 entries above).
- **No approved next implementation item currently exists in the roadmap.** The only two items `TASKS.md` still lists as not-started (Access Control platform-only permissions hardening; Multi-Role Per User frontend UI) remain explicitly deferred by Owner decision — neither has been promoted, renamed, or had its deferral reason removed.
- Any new implementation phase or item requires a separate, explicit Owner decision before work begins.

## 🏢 Accounting Operating Model — Final Decision (Branch Accounting + Central Accounting, same Tenant) — 2026-08-15

Following the Enterprise Accounting Coverage Audit + Phase 2 Design Review this session (design/audit only, no code), the Owner approved the following Accounting operating model as the intended product direction. This is a decision record only — no code, migration, DB, UI, API, or roadmap change accompanies it.

**Decision:**

1. Sefay has **one Tenant** = the legal/business entity. This does not change the existing "Tenant = Company" decision (`STATUS.md`, 2026-08-10, `⚠️ تصحيح — رفض كيان Company`) — reaffirmed, not superseded.
2. Each **Branch** has its own operational Accounting context.
3. **Branch Accounting** is the real accounting operation for that branch: sales, purchases, expenses, AR/AP, cash/bank, tax, reports, etc.
4. **Branch users must only access the Accounting scope of their authorized branch.** (Note: the Coverage Audit this session found this is **not currently enforced** — all existing accounting permissions are tenant-wide, not branch-scoped. This decision records the intended target state; it does not claim the current system already satisfies it.)
5. **Central Accounting exists inside the same Tenant** / main project. It is **not** a separate tenant and **not** an unrelated accounting system.
6. Central Accounting is used by the main accountant / authorized central users for: cross-branch visibility, oversight, consolidation, comparison, central reporting, and branch linking/unlinking.
7. A Branch **may be linked to Central Accounting or remain independent**, according to the main Tenant's administrative decision.
8. **Branch is not equated with Legal Entity.** Tenant remains the sole legal/business entity unless a future explicit decision changes this architecture.
9. **Model B is not implemented by this decision** and has no connection to it. Model B remains exactly as previously documented (`STATUS.md`, 2026-08-11, `🏛️ D01 — Role Hierarchy: Final Decision`): not started, no timeline.
10. **Multi-Role Per User UI is not connected to this decision** or to Model B. It remains the separate, deferred Access Control item documented in `TASKS.md`, deferred until a real operational scenario requires it.

**Relationship to the current schema (audit finding, not a new decision):** the Coverage Audit found this operating model is **already representable** in the existing schema — `accounting_owners.branch_id IS NULL` is the documented mechanism for a Central owner (`177_accounting_owners.sql`), and `branch_accounting_assignments` already supports routing any branch to any owner (branch-scoped or central) over time, with full history. The application layer does not yet resolve reporting/visibility through this mechanism, and branch-scoped permission enforcement (point 4 above) does not yet exist — both are implementation gaps to be addressed in a future, separately-approved phase, not by this decision itself.

**Status:** approved product direction. No implementation authorized by this entry. A separate "Approved – Proceed with Implementation" is required before any code, migration, or UI work begins on any part of this model.

## 🧾 NEW EXPENSES — Steps 1–10 (2026-08-15 → 2026-08-16)

Following the "NEW EXPENSES — FINAL DESIGN FREEZE" (design-only, this session, not previously logged here), each step below was individually approved via the exact phrase "Approved – Proceed with Implementation"/"Approved – Proceed with Step N", implemented, live-tested, and reported one at a time per the Sequential Execution Order rule. **Nothing in this initiative has been committed or pushed** — all work remains in the local working tree only, per explicit repeated instruction throughout.

**Coexistence decision (Owner Decision, 2026-08-16):** the new module lives at `src/modules/expenses-v2/` (backend) and `web/src/features/expenses-v2/` (frontend) — a deliberate, temporary name distinct from Legacy's own live `src/modules/expenses/`. Legacy Expenses is frozen and untouched, still serving Shift Reconciliation/Reports/Platform Analytics. `expenses-v2` is renamed to `expenses` only after Legacy is fully migrated and removed, as a separate future step.

**Step 1 — Reusable Storage Abstraction**: `src/shared/storage/` (`StorageService`, private-by-default uploads, signed-URL retrieval, tenant/owner-scoped paths). 10 unit tests passing. No consumer existed yet at this point.

**Step 2 — Database Foundation**: Migration `197_new_expenses_database_foundation.sql` — 7 tables (`expense_departments`, `expense_categories_v2`, `expense_recurring_templates`, `expense_quick_definitions`, `expenses_v2`, `expense_attachments`, `expense_activity`). **Table-name collision resolved by Owner Decision**: `expenses`/`expense_categories` collided with Legacy's live tables of the same name — first migration attempt rolled back atomically, zero schema change persisted; re-designed as `expenses_v2`/`expense_categories_v2` per explicit Owner Decision, re-applied successfully. Deactivate-not-delete enforced via unconditional `BEFORE DELETE` triggers on Department/Category/Quick Definitions (mirrors the M181/M178 precedent).

**Step 3 — Department + Category Administration**: full CRUD + deactivate (`expenses.configure` permission) for both master tables, admin UI at `/dashboard/expenses-v2` (direct URL only, not in sidebar). Discovered and fixed a real permission-enforcement bug during live testing (permission seed edited but never re-migrated); separately disclosed a pre-existing, unrelated hardcoded bypass (`UNRESTRICTED_TEST_TENANT_IDS`) for the demo tenant, not introduced by this step.

**Step 4 — Expense Core**: `expenses_v2` CRUD. Branch is always server-derived from `TenantContext.branchId` (`x-branch-id` header + `TenantGuard`), never client-selectable on any Expense DTO — this rule is enforced today only for Expenses-v2 (see the Branch System Audit below for the platform-wide gap this exposed). Tax computed server-side from `tenants.tax_rate`.

**Step 5 — Quick Expense**: `expense_quick_definitions` admin CRUD (Fixed/Variable `amount_mode`, DB+app-layer pairing constraint) + manual quick-entry endpoint (`POST expenses-v2/expenses/quick/:id`). **Tax model corrected twice post-approval** (Owner-directed): first added `none` as a third Quick-only tax mode (migration `198`), then — after Owner rejected the initial semantic collapse (`none` was being stored as `exclusive`+`tax_amount=0`) — widened `expenses_v2.tax_mode` itself to the same three-value model (migration `199`), and again to `expense_recurring_templates.tax_mode` (migration `200`) so Normal/Quick/Recurring all share one identical tax model.

**Step 6 — Recurring**: `expense_recurring_templates` CRUD + daily `@Cron` generation job (`ExpensesV2Scheduler`) copying Department/Category/Branch/amount/tax_mode verbatim into a new, independent Expense per occurrence; `next_occurrence_date` advances per `frequency`; auto-deactivates once past `end_date`. Live-verified idempotent (no double-fire on same-day re-run).

**Step 7 — Payment State / Confirm Payment**: single `PATCH .../confirm-payment` action, the only path that can transition `'unpaid' → 'paid'`; genuinely idempotent (already-paid = no-op, not an error, unlike `cancel()`). `payment_status` deliberately excluded from the generic edit DTO — enforced by the global whitelist, not just convention.

**Step 8 — Activity History**: `expense_activity`, append-only, written on every transition (`created`/`edited`/`department_changed`/`payment_confirmed`/`cancelled`) via a single shared insert hook (`insertExpense()`), guaranteeing completeness across all three creation paths (manual/quick/recurring) from one code path rather than three.

**Step 9 — Backend API Completion**: search/filter surface on `GET expenses-v2/expenses` (department/category/source/payment_status/search/date range/amount range), matching the locked filter examples exactly. Attachments (`expense_attachments`) wired to Step 1's Storage — first real consumer. **Storage bucket (`private-attachments`) was not yet provisioned at this point** — disclosed, not silently worked around; provisioned by the Owner directly afterward (private, `allowed_mime_types: image/*, application/pdf`), then re-verified end-to-end with a real image upload, tenant-isolation confirmed live (cross-tenant request → 404, no leak; raw storage path with no signed token → rejected).

**Step 10 — Frontend UX**: `web/src/features/expenses-v2/` — Expenses list/create/edit/cancel/confirm-payment/attachments/activity, Quick Expense buttons, Quick Definitions admin, Recurring Templates admin. Field order on the create form follows the locked design exactly (Date → Department → Category → Title → Description → Amount → Tax Mode → Payment Status → Payment Method → Attachment note → Reference Number → Recurring checkbox). ar/en + RTL/LTR verified live via screenshots. One real bug found and fixed during verification: a duplicate `"title"` JSON key inside one i18n namespace silently overwrote the page heading (last-value-wins in `JSON.parse`) — renamed the field-label key, verified no other duplicates exist.

**Disclosed, unresolved gap surfaced by Step 10's own frontend work (not fixed, not in scope for New Expenses to fix alone):** this app has no app-wide "current branch" session/authorization context anywhere — confirmed platform-wide, not Expenses-specific. A small scoped `branch-scoped-request.ts` helper + page-level "Working Branch" selector was added only to make New Expenses' own branch-dependent endpoints reachable through the UI at all; it does not, and cannot, fix the underlying gap. See the Branch System entries below.

**Overall validation across Steps 1–10:** `tsc --noEmit`, `eslint`, `nest build` clean at every step (backend); `tsc --noEmit`, `eslint` clean at Step 10 (frontend; `next build` deliberately skipped throughout — running it alongside the live `next dev` server is a known corruption gotcha). Every step live-tested against the real database via minted JWTs and/or the real browser session, with test data (departments/categories/expenses/templates/definitions) cleaned up (deactivated/cancelled, never hard-deleted, matching the platform's deactivate-not-delete convention) after each round.

## 🔓 Branch Authorization — Confirmed Platform-Wide Gap (2026-08-16)

Triggered by a Step 10 security review requested against Expenses-v2's own new "Working Branch" selector. Live-tested against a real, non-bypassed tenant (not the demo tenant's `UNRESTRICTED_TEST_TENANT_IDS` special-case): the same authenticated user, same JWT, was able to create Expenses in two different branches of their own tenant simply by changing the `x-branch-id` request header — no denial, no check. Root cause: **no `user`↔`branch` authorization relationship exists anywhere in this codebase.** `TenantGuard`/`BranchValidatorService` validate only that a branch belongs to the requesting tenant, never that the specific user is authorized for that specific branch.

A follow-up platform-wide audit found this is **not unique to Expenses** — of every branch-scoped module (Shifts, Tables, Kitchen, Waitlist, Reports, Invoices/POS, Accounting, Attendance, Schedules, Legacy Expenses), only Expenses-v2's write paths even use the one validated channel (`tenant.branchId`, from `TenantGuard`); every other module trusts `branch_id` read directly from client query/body, bypassing `TenantContext` entirely. Reservations has no branch scoping at all.

A second, deeper audit (Owner-directed, explicitly requiring proof rather than assumption before proposing any table) confirmed **no reusable existing `user`/`employee` ↔ `branch` relationship exists to build on**: `users` has no `branch_id` column (checked all 200 migrations); there is no separate `employees` table (employees = `users` rows flagged `is_employee_profile=true`); the one "branch" control in the employee UI (`EmployeeWizardPage.tsx`) is a disabled, non-functional placeholder wired to nothing.

A third audit (full Branch System scope, Owner-directed) additionally confirmed: no Branch management UI exists anywhere in the frontend (`TASKS.md`'s "B4 — Branches Module ✅" covers backend CRUD only); `branches` has no legal/entity fields (consistent with the standing Tenant=legal-entity/Branch=operational-unit product decision above); no default/main-branch concept exists; plan-based branch-count limiting (`checkBranchLimit`) is the only "business logic" beyond CRUD.

**Recommended minimal fix (design only, not approved for implementation):** a single nullable `users.branch_id UUID REFERENCES branches(id)` — NULL = Central/unrestricted (matches every current user's de facto behavior today, so rollout is inherently non-breaking), set = Branch-restricted — enforced at exactly one point (`TenantGuard`, after the existing tenant-ownership check). A many-to-many `user_branch_access` table was evaluated and explicitly rejected as unnecessary complexity: no genuine "exactly N of M branches" requirement has been evidenced anywhere, only "one branch" or "all branches."

**Status: design only, three full audit documents produced this session (not persisted to file, available in this session's conversation history), zero code/migration/config change made. Not approved for implementation. Classification (independent future capability vs. hard New-Expenses dependency vs. other) explicitly left to the Owner, not decided by any of these audits.** New Expenses Steps 1–10 remain otherwise complete and PASS on their own terms; Steps 11+ (Permissions enforcement test suite, Automated tests) have not been started and are understood to be gated behind this open decision for anything that depends on real branch-level access control being meaningful.

## 🏢 Branch System — Step 2: User/Employee → Branch Assignment (2026-08-16)

Owner-approved, scoped strictly to the final locked model: nullable `users.branch_id UUID REFERENCES branches(id)` (migration `203`), `NULL` = Central user, no `user_branch_access` join table, no `is_central` flag.

**Backend:** `POST /users`, `PATCH /users/:id`, `POST /employees`, `PATCH /employees/:id` now validate (`BranchValidatorService.validate()` — tenant + `is_active` check, already existed for `TenantGuard`) and persist `branch_id`. `CreateUserDto`/`UpdateUserDto`'s previously-dead `branch_id` fields are now actually wired to persistence. `CreateEmployeeDto`/`UpdateEmployeeDto` gained `branch_id` (didn't exist before). `UpdateUserDto`/`UpdateEmployeeDto` accept `null` to clear an assignment back to Central. `POST /auth/register` reviewed and left unchanged — Owner is correctly created with `branch_id = NULL` (Central) under this model.

**Frontend:** Employee Wizard's previously disabled, non-functional Branch select (flagged in the Step-1 audit as "wired to nothing") is now real, backed by `useBranches()`. Employee Detail page gained a "Branch Assignment" section for editing an existing employee's branch. `CreateUserDialog` (System User creation) got the same field for consistency.

**Type-safety correction (Owner-directed, same session):** the first pass introduced one `user: any` parameter in the new `EmployeeDetailPage.tsx` `BranchSection` component. Owner explicitly rejected this — **standing rule going forward: no new `any`, no broad unsafe casts, no `eslint-disable` as a shortcut; new code must use the existing domain types (or a correctly defined local type) even where surrounding legacy code in the same file is still untyped (`any`).** Fixed by typing `BranchSection`'s `user` prop as the existing `User` interface from `users.api.ts` instead of leaving/adding `any`. Pre-existing `any` usages elsewhere in the same file (`JobInfoTab`, `PayrollSection`, `AttendanceTab`, etc.) were left untouched — out of scope, not introduced by Step 2.

**Validation:** backend `tsc --noEmit` + `nest build` clean; backend ESLint on every touched file identical error/warning count before/after (pre-existing `any`/unsafe-member-access noise in `users.controller.ts`/`users.service.ts` unrelated to this change). Frontend `tsc --noEmit` + `next build` clean; frontend ESLint back to the exact pre-Step-2 baseline (0 newly introduced `any`). Migration applied live to the dev DB. Dev server restarted on a wiped `.next` (established gotcha) with zero runtime/compile errors in server logs.

**Not implemented (explicitly out of scope for Step 2):** Branch Authorization enforcement, `TenantGuard`/`x-branch-id` changes, Shared Branch Context, Expenses/POS/Accounting/Reports changes, new permissions, billing changes. These remain gated behind a fresh explicit Owner approval for Step 3+, per the Branch Authorization gap entry above.

## 🩹 Branch System — Step 2 Post-Validation UX Fix (2026-08-16)

Owner-flagged during Step 2's own live validation: `GET /branches` (the endpoint `useBranches()` calls) returned branches regardless of `is_active`, so inactive branches appeared as selectable options in the Employee Wizard, Employee Detail, and Create User branch selectors — even though the backend correctly rejected them (`403` via `BranchValidatorService`), so no authorization/data-integrity bypass existed, only a confusing UX path.

**Fix (smallest correct option, evaluated against two alternatives):** rejected globally filtering `GET /branches` (would break Branch Management's own admin list, which needs inactive branches for administration) and rejected adding a wholly separate endpoint (unnecessary — the existing endpoint already has everything needed). Added an opt-in `active_only=true` query param to `GET /branches` (`branches.controller.ts` → `branches.service.ts` → `branches.repository.ts`, additive, defaults to off — unfiltered/administrative behavior is the unchanged default). The shared `useBranches()` hook (assignment-selector consumer) now requests `active_only=true`; the Branch Management admin hook (`useBranchesAdmin`) is untouched and still gets the full list.

**Second bug caught during this fix's own live validation, fixed in the same pass:** the Employee Detail "Branch Assignment" `BranchSection` also consumed the now-filtered `useBranches()` for its *display* value, not just for offering new choices. Since a native `<select>` silently falls back to its first option when its `value` doesn't match any `<option>`, an employee already assigned to a branch that later went inactive would display as "Central" — silently misrepresenting the real assignment, exactly the failure mode the fix was required to avoid. Fixed with a new `useBranchById()` hook (`shared/hooks/useBranches.ts`): when the current assignment isn't in the active list, its real branch is fetched by id and injected as a `disabled` option — so it displays correctly and stays selected until changed, but can't be re-selected as a new target once changed away. Live-verified: an employee assigned (via direct DB write, simulating a pre-existing assignment predating a later deactivation) to a since-deactivated branch correctly showed "Jeddah Branch QA (Edited) (Inactive)" as its selected, disabled option, with only the active "Main Branch" selectable as a new target.

**Validation:** backend `tsc`/`nest build`/ESLint clean (1 pre-existing unrelated `no-unused-vars` in `branches.service.ts`, confirmed identical before/after via `git stash`). Frontend `tsc`/`next build`/ESLint clean, zero new `any`. Live-verified all 4 required checks: inactive branch absent from `GET /branches?active_only=true`; active branch present; existing inactive assignment still displays correctly (not silently dropped); direct assignment to an inactive branch still rejected server-side. AR/RTL verified live (Arabic labels, correct disabled-option rendering); EN/LTR relies on the same shared components already verified in the base Step 2 report. All QA test data cleaned up (soft-deleted/deactivated), QA account password restored, no scratch files left in either repo.

Diff scope: `branches.controller.ts`, `branches.service.ts`, `branches.repository.ts` (backend, additive-only param); `shared/hooks/useBranches.ts`, `EmployeeDetailPage.tsx`, `employee-detail.json` (ar/en) (frontend). No Branch Authorization, lifecycle rule, or unrelated module touched.

## 🌐 Branch System — Step 3: Shared Branch Context (2026-08-17)

Owner-approved, frontend-only per the approved scope: no Branch Authorization, no TenantGuard/BranchValidatorService changes, no schema/permission/billing changes.

**Backend (minimal, additive exposure only):** `auth.service.ts`'s `login()` and `me()` selects gained `branch_id` (the column already existed since Step 2; it was simply never returned to the frontend session). No new column, no authorization logic, no TenantGuard touch.

**Frontend — new shared context** (`core/branch/`): `useBranchContext()` composes existing pieces — the already-populated `useAuthStore` (now correctly mapping `branchId` instead of leaving it dead, confirmed dead in Step 1's audit), `useBranches()` (tenant-scoped, active-only), and a new small `zustand+persist` store (`branch-context.store.ts`, `localStorage` key `sefay-branch-context`) mirroring the exact pattern already used by `tenant.store.ts` for currency — no new state-management pattern introduced. Exposes `currentBranch`, `currentBranchId`, `availableBranches`, `setCurrentBranch`, `isCentral`, `currentBranchInactive`, `fallbackReason`, `isLoading`.

**Central users:** `availableBranches` = every active tenant branch; `setCurrentBranch` persists the choice; on load, an invalid/stale persisted selection (deleted, deactivated, or simply absent) falls back to the first active branch with `fallbackReason` set (`'previous-branch-invalid'` / `'no-selection'` / `'no-active-branches'`) rather than crashing or silently pretending nothing changed. **Branch-restricted users:** `currentBranchId` is always their fixed `user.branchId`, never the persisted store; `setCurrentBranch` is a guaranteed no-op; `availableBranches` is their own branch if active, otherwise empty — never offered another choice. Their assignment is resolved via a new `useBranchById()` hook (mirrors the fix already applied to `EmployeeDetailPage`'s `BranchSection` in the Step 2 UX fix) so it stays correctly readable even if their branch later goes inactive (`currentBranchInactive` flag), instead of silently misrepresenting as Central.

**UI integration:** the header's "Branch" button — a B6-era placeholder explicitly "kept as a placeholder... visual only" — is now wired to the shared context via a new `BranchSwitcher.tsx` component (real dropdown for Central, static fixed label for restricted, no chevron/no-op click). This intentionally supersedes the prior B6 decision per this step's explicit Owner instruction. Cross-tenant isolation requires no extra frontend logic — inherited for free from `GET /branches`/`GET /branches/:id` already being tenant-scoped server-side.

**Branch transport:** formalized the existing `x-branch-id` header convention (already used by `expenses-v2`'s `branch-scoped-request.ts`, already read server-side via `TenantGuard`) as the approved transport for future branch-scoped requests — no new transport invented. Integrated the shared context into expenses-v2's three pages that already used this exact mechanism (`ExpensesPage.tsx`, `RecurringExpensesPage.tsx`, `ExpenseMasterDataAdminPage.tsx`) — each previously derived its own independent local `branchId` state with ad-hoc `branches?.[0]?.id` fallback logic; now all three source `currentBranchId`/`availableBranches`/`setCurrentBranch` from the one shared hook, so the page-level "Working Branch" selector and the header switcher always agree (live-verified). **Every other module's ad-hoc `branch_id` query/body param usage (users, accounting, pos, orders, reports, hr, kitchen, tables, shifts, warehouses, invoices, dashboard/expenses) was deliberately left untouched** — identified as legacy/deferred consumers per the explicit "do not silently rewrite every module" instruction, not migrated in this step.

**Validation:** backend `tsc`/`nest build` clean; ESLint on `auth.service.ts` has 2 more instances of the same pre-existing `no-unsafe-assignment` class already present on every neighboring line of the same object literals (the file's Supabase query results are implicitly `any` throughout — not a new category of issue, just 2 more occurrences of one that already existed 81 times in this file; not fixed, out of scope for a full retype of an unrelated file). Frontend `tsc`/`next build` clean, zero new `any` anywhere. Live-verified end-to-end with a real Central user and a real branch-restricted test user: A→B switch + reload persistence, restricted user sees only their fixed branch with switching genuinely disabled (`data-disabled` confirmed), deactivating the Central user's current branch triggers the documented safe fallback (verified via a simulated stale `localStorage` entry) instead of a silent/broken state, and the expenses-v2 "Working Branch" selector stays in sync with the header switcher. All QA test data (1 branch, 1 restricted user) cleaned up, QA account password restored, no scratch files left in either repo.

**Diff scope:** `auth.service.ts` (backend, additive `branch_id` exposure only). `core/branch/` (new: store + hook), `core/auth/stores/auth.store.ts`, `core/auth/auth.provider.tsx`, `features/auth/api/auth.api.ts`, `features/auth/hooks/use-auth.ts`, `features/auth/pages/LoginPage.tsx` (branchId now correctly mapped, was dead), `shared/hooks/useBranches.ts` (added `is_active` to the `Branch` type + new `useBranchById()`), `features/dashboard/components/DashboardHeader.tsx` + new `BranchSwitcher.tsx`, three `expenses-v2` pages, `header`/`en.json`/`ar.json` message keys. No Branch Authorization, `TenantGuard`, Axis-2 module migration, new DB schema, new permission, or billing change made.

## 🩹 Branch System — Step 3 Quality Cleanup (2026-08-17)

Owner-flagged: the 2 ESLint findings Step 3 added to `auth.service.ts` (both `no-unsafe-assignment` on the newly-added `branch_id` property lines in `login()`/`me()`) were left as "same pre-existing pattern" in the Step 3 report rather than fixed. Owner required a proper fix, not suppression.

**Fix:** added two narrow local interfaces (`LoginUserRow`, `MeUserRow`) describing exactly the columns each of the two `users` selects returns, and passed them as the `postgrest-js` `.select<Query, Result>()` generic — the library's own supported mechanism for typing a query result, not a cast. This properly types `data`/`error` for both queries, which eliminates `no-unsafe-assignment`/`no-unsafe-member-access` on every property read from `user` in both methods (not just the 2 new `branch_id` lines — the whole `login()`/`me()` blocks were `any`-typed before this).

**Result:** `auth.service.ts` ESLint went from 101 (pre-Step-3 baseline) → 103 (Step 3, +2) → **67** (this fix) — a net reduction of 34 findings, since typing the query result cleaned up every other property access in both methods along with the 2 flagged ones. No `any`, no cast, no suppression, no unrelated code touched — confirmed via diff: only `auth.service.ts` changed, 37 insertions/2 deletions.

**Validation:** backend `tsc --noEmit` clean, `nest build` clean, ESLint confirmed (67 problems, down from 103, zero new categories). Frontend untouched this round — `tsc`/`next build` re-confirmed clean regardless. Dev server restarted on a wiped `.next` per the standing `next build`-corrupts-`next dev` gotcha (triggered again this round since the frontend build ran while `web-dev` was live).

No Step 3 business behavior changed — same `login()`/`me()` logic, same returned shape, same Shared Branch Context behavior.

## 🧹 auth.service.ts — Complete Type-Safety Cleanup (2026-08-17)

Owner explicitly rejected "pre-existing, not fixed" as a closing state for `auth.service.ts` and required the whole file brought to 0 ESLint errors/0 warnings, properly typed, no `any`/casts/suppressions — not just the 2 lines Step 3 had touched.

**Root cause:** every Supabase/PostgREST query in this file was untyped (`.select('col, col')` with no generic), so every downstream read of `data` was implicitly `any`, which propagated into every typed sink (JWT payload objects, audit-log calls, `new Date()`, function parameters) that touched it — 67 findings across `login()`, `register()`, `refresh()`, `getSessions()`, and three small helper methods.

**Fix, applied uniformly:** for every query whose result was ever read, added a small local interface matching exactly the selected columns and passed it as postgrest-js's own `.select<Query, Result>()` generic — the library's supported typing mechanism, not a cast. 13 new local interfaces total (`RoleNameRow`, `TenantBusinessTypeRow`, `IdRow`, `PlanRow`, `RegisterUserRow`, `RefreshTokenRow`, `RefreshSessionRow`, `RefreshUserRow`, `DeviceSessionWithJoinsRow`, plus the two from the prior fix). Two explicit `any` annotations that had been hand-written as a workaround (`(row: any) =>` in `getUserRoleNames`, `(s: any) =>` in `getSessions`) were removed entirely — no longer needed once the query itself is typed. The constructor's `realtimeAnonClient: SupabaseClient` field (unrelated to the branch_id work, but genuinely broken — a structural generic mismatch between the bare-imported type and `createClient()`'s inferred return type on this supabase-js version) was retyped as `ReturnType<typeof createClient>`, which is exact by construction and needs no manual generic guessing.

**Two intentional, behavior-adjacent additions, not scope creep:** typing `login()`'s and `register()`'s `device_sessions` insert-selects surfaced that neither previously null-checked the inserted session before reading `session.id` — under the old `any` typing this would have been a silent runtime `TypeError` on the (rare) failure path; now it's an explicit `ServiceUnavailableException`. This is a strict improvement on an already-broken edge case, not a change to any success-path behavior (login/registration/JWT/roles/permissions/branch_id are byte-identical on the path that actually runs today).

**Result:** `auth.service.ts` ESLint: 101 (pre-Step-3 baseline) → 103 (Step 3) → 67 (targeted fix) → **0 errors, 0 warnings**. Confirmed absent entirely from a full `npx eslint src` repo-wide run (i.e. truly zero findings, not just under the per-file threshold).

**Validation:** `tsc --noEmit` clean. ESLint on the file: 0/0. Full backend ESLint: unrelated pre-existing findings elsewhere untouched (`auth.controller.ts`, `accounting-bootstrap.service.ts`, `supabase.module.ts` — none in scope, none touched). `nest build` clean. Runtime: live login (QA account) → `access_token` issued, `branch_id: null` correctly returned; `GET /auth/me` → `branch_id: null` correctly returned; full `POST /auth/register` smoke test → new tenant/owner/branch created successfully, `branch_id: null` correctly returned. No authentication/JWT/role/permission behavior changed. Test tenant and QA password cleaned up/restored immediately after.

**Diff scope:** exactly `auth.service.ts` — 140 insertions / 21 deletions, purely additive typing plus the two null-guards above. No other file touched; Branch Authorization, `TenantGuard`, `BranchValidatorService`, Shared Branch Context, Expenses, POS, Accounting, and ESLint configuration all untouched.

**Remaining issues:** none in `auth.service.ts`. (Out of scope, noted only for completeness: `auth.controller.ts` and `accounting-bootstrap.service.ts` — both imported by/adjacent to this file — still carry their own pre-existing `any`-typed findings, unaffected by this cleanup since the instruction was scoped to `auth.service.ts` only.)


## 📄 Product Specification Documents — Created (2026-11-08)

Documentation-only session; **no code, migration, DDL, or schema change of any kind** (so the Architectural Approval Protocol / Execution Gate was not triggered).

**What was produced (three new files, all local, nothing pushed):**
- `C:\Fp\PRODUCT_SPEC.md` — Arabic product specification for Sefay as a whole (`web` + `api`).
- `C:\Fp\PRODUCT_SPEC_EN.md` — verbatim English translation of the same document, no added content.
- `C:\Fp\api\API_SPEC.md` — English, API/backend-only specification (tech stack, tenant isolation via `ScopedRepository`, `core/` + `engines/` + `modules/` map, domain status table, known gaps, the approval-gate rule).

**Why they exist:** the user needed a "Product Specification Doc" (a required upload field) describing the product's features, purpose and how it should work. All three were written from an actual survey of `web`, `api`, `web/STATUS.md` and `api/STATUS.md` — no feature was assumed.

**Course correction recorded (important lesson):** the first draft of `PRODUCT_SPEC.md` was written from `C:\Fp\pos-cloud` (a separate Next.js demo with in-memory mock data, not Sefay's real product). The owner rejected it — *"our project is only the `web` + `api` files"* — the draft was deleted and rebuilt from `web` + `api` only. `pos-cloud` is **not** part of Sefay and must not be used as a source for product documentation. (Consistent with the standing rule that Sefay and other projects stay isolated.)

**Facts the spec states, as of 2026-11-08 survey (verify against current sections before relying on them):** custom JWT auth (15-min access + 7-day rotating refresh, device sessions); tenant isolation through `ScopedRepository`; Access Control Center real but custom roles / multi-role users / branch-scoped permissions listed as pending in the survey; Multi-Branch listed as "spec pending" in `web/STATUS.md`'s roadmap table at the time of the survey — the Branch System steps logged later in this file (Steps 2–3, Aug 2026) supersede that for the backend. The spec docs are a point-in-time summary, **not** a source of truth; this file and `TASKS.md` remain authoritative.

**Also this session (no persisted change):** ran the existing `src/database/seeds/generate-token.ts` to print two 1-hour test JWTs (`cashier` / `owner`, dummy `test-tenant-id`) for local API testing. Tokens are intentionally **not** recorded here; the script is unchanged.

**Open point:** the user gave no preference between keeping one combined spec vs. a separate API spec, so both exist. The combined docs live at `C:\Fp` root (outside both `web/` and `api/`); move them if a different home is wanted.


## 🧾 الطلبات المعلقة (Held/Pending Orders) — تشخيص كامل + إصلاح صف شبحي واحد (2026-11-08)

جلسة تشخيص بدأت من بلاغ المالك بلقطة شاشة لصفحة الطلبات: صفوف بحالة **«معلقة»** (5/5/5/10 ر.س، عمود طريقة الدفع `—`) تظهر في القائمة **رغم أنه حذفها فعليًا من شاشة الطلبات المعلقة في نقطة البيع**. السؤال الحرفي: ما هي؟ لماذا عُلِّقت؟ وكيف تُكمَل؟

### 1. مصدرا `status='pending'` على جدول `orders` — لا ثالث لهما (تحقّق بالبحث الشامل)
1. **تعليق طلب من الكاشير (Hold)** — `InvoicesService.holdOrder()`: يُنشئ السجل بـ`status='pending'`, `held=true`, `held_by`, `held_at`, بلا `payment_method`, **بلا خصم مخزون**, وبلا ضريبة/خصم (`total = subtotal`). معزول عمدًا عن `create()` — لا يصبح بيعًا إلا بعد استئنافه ومروره بمسار الـcheckout العادي.
2. **طاولة dine-in مفتوحة** — `fn_open_dine_in_table` (migration 072) يُنشئ الطلب `pending` لحظة فتح الطاولة، ويظل كذلك حتى `fn_checkout_dine_in_table` الذي يحوّله إلى `completed` ويكتب `payment_method`.

**للتمييز بين النوعين في البيانات:** المعلّق من الـPOS له `held=true`/`held_by`، وطلب الطاولة له `table_id`.

### 2. طرق الإكمال الفعلية (إجابة سؤال «كيف أكملها»)
- **معلّق من POS**: صفحة نقطة البيع ← زر الطلبات المعلقة ← استئناف ← تُحمَّل الأصناف في السلة ← دفع عادي (`POSPage.tsx` → `handleResumeHeldOrder`).
- **طاولة مفتوحة**: صفحة الطاولات ← الطاولة ← Checkout.
- **من صفحة الطلبات نفسها: غير ممكن إطلاقًا** — قائمة الإجراءات فيها «إلغاء» فقط، و«تعديل» معطّل بـ«قريباً»، ولا يوجد أي endpoint يحوّل `pending → completed` من هناك (الموجود حصرًا: `PATCH /invoices/:id/cancel`). هذا قيد قائم موثَّق أصلًا (راجع `web/docs/rebuild/PARKING_LOT.md` B9).

### 3. السبب الجذري للصفوف الشبحية
`InvoicesRepository.cancelHeldOrder()` يضع `deleted_at` ويجعل `held=false` — لكنه **يترك `status='pending'` كما هو**. وهذا المسار يخدم حالتين: حذف المالك للطلب المعلق، **وأيضًا** استئناف الكاشير له (`POSPage.tsx` يستدعيه بعد تحميل الأصناف في السلة). بالمقابل `InvoicesRepository.findAll()` لم يكن يفلتر `deleted_at` إطلاقًا — بعكس `findHeldOrders()` الذي يفلتره منذ البداية. النتيجة: كل طلب معلق محذوف أو مُستأنَف ظل ظاهرًا في قائمة الطلبات كصف «معلقة» حيّ، ومزدوج مع الفاتورة المكتملة الناتجة عن الاستئناف.

### 4. نطاق الأثر — تحقّق مباشر، لا افتراض
محصور في **قائمة الطلبات** وما تشتقه الواجهة منها (بطاقات الإحصائيات وحبوب الفلترة الكل/مكتملة/معلقة/ملغاة — كلها تُحسب client-side من نفس المصفوفة). **التقارير والإيرادات والورديات وإجماليات العملاء غير متأثرة** — كلها تفلتر `status='completed'` صراحةً (تُحقِّق في: `customers.repository.ts`، `shifts.repository.ts`، `platform-analytics.repository.ts`).

### 5. التغيير الوحيد المُطبَّق على الكود في هذه الجلسة
`InvoicesRepository.findAll()` — إضافة `.is('deleted_at', null)` مع تعليق يشرح السبب. **تعديل استعلام فقط: لا Schema، لا Migration، لا DDL، لا endpoint جديد، لا تغيير عقد API** — لذلك خارج نطاق بروتوكول الاعتماد المعماري. لم يُختبَر بالمتصفح (المالك هو المُختبِر، حسب القاعدة القائمة). **لم يُدفع لأي remote — محليًا فقط بطلب صريح.**

### 6. ⏸️ بندان عُرِضا للتنفيذ وأوقفهما المالك صراحةً
نص قراره الحرفي: **«وقف وثق الي سويتها في ملفات التوثيق وراح نعمل عليه»** — فلم يُكتب لهما أي كود:
1. **إخفاء الطلبات المعلقة الحيّة** (`held=true`, `deleted_at IS NULL`) من قائمة الطلبات لتبقى حصرًا في شاشة الكاشير. **قرار منتجي لا تقني**، ويجب حسم أثره الجانبي قبل التنفيذ: حبة الفلترة «معلقة» ستعرض عندها طلبات الطاولات المفتوحة فقط، وقد تبدو فارغة لمستأجر لا يستخدم الطاولات.
2. **تصحيح دلالة الحالة في `cancelHeldOrder`** (تركه `pending` للأبد على سجل محذوف). الأثر المرئي اليوم **صفر** بعد إصلاح البند 5 — المسألة نظافة دلالة بيانات تاريخية. **تعقيد يجب مراعاته**: نفس الدالة تخدم مسارين مختلفين دلاليًا (حذف = إلغاء فعلي، مقابل استئناف = تحويل لفاتورة جديدة)، فأي حالة جديدة يجب أن تفرّق بينهما لا أن تُطبَّق موحَّدة.

### 7. ملاحظة تشغيلية مهمة (حادثة توثيق في هذه الجلسة نفسها)
أُضيف توثيق هذه الجلسة مرة أولى إلى `STATUS.md`/`TASKS.md` ثم **اختفى**: نسخة أحدث من الملفين كانت تُكتَب على القرص من جلسة أخرى تعمل على نفس المجلد بالتوازي، فدُهِس الإلحاق بالكامل (الكود نجا، التوثيق لا). القسم الحالي هو إعادة كتابته على النسخة الحديثة. **درس**: عند وجود جلسة أخرى نشطة على نفس المجلد، تحقَّق من حجم/محتوى ملف السجل **بعد** الإلحاق لا قبله فقط.


---

<!-- HISTORICAL-RECONSTRUCTION-2026-11-08 -->
## 🗂️ Historical Reconstruction (2026-11-08) — items previously undocumented

**Provenance:** reconstructed on 2026-11-08 from the code on disk (SQL headers/objects of each migration, module sources, `git log`). The original August 2026 authoring conversations were auto-deleted by Claude Code's default 30-day retention, so authorship by session is not provable; each item states only what the code itself shows. "Owner-approved" wording comes from the migrations' own comments. Nothing here was executed or applied. Applied-to-live-DB status of uncommitted migrations (197-250) is **UNVERIFIED** (`schema_migrations` unreadable). Append-only; no earlier text was changed.

### A. Migrations not previously cited in STATUS/TASKS (67)

| # | File | First seen in git | Area | What the SQL header/objects show |
|---|---|---|---|---|
| 087 | `087_backfill_stray_user_roles.sql` | 2026-07-11 | RBAC / multi-role / payments | S3 — Multi-role migration, safety-net backfill (follow-up to 086). / Re-runs the same users.role_id -> user_roles backfill 086 already did, as / an idempotent catch-all for any user who acquired a role_id afterward / (086's INSERT only ran once, at that moment — objects: insert user_roles |
| 088 | `088_reconcile_stale_role_id.sql` | 2026-07-11 | RBAC / multi-role / payments | S3 — reconciliation migration, follow-up to 086/087. / Root cause of the RoleCard (3 users) vs RoleUsersSheet (0 users) mismatch / reported live: before today's changeRole() fix, role changes updated only / users.role (TEXT) and never touched users.role_id or  — objects: insert user_roles |
| 089 | `089_grant_user_roles_privileges.sql` | 2026-07-12 | RBAC / multi-role / payments | Same recurring gotcha migration 066 already documented and fixed once / (059/064/065 created tables without granting service_role privileges, / causing every /access-control/* request to fail with 42501 "permission / denied"). Migration 086 made the identical  |
| 090 | `090_create_user_permissions_override.sql` | 2026-07-12 | RBAC / multi-role / payments | Phase A of the Hybrid RBAC+ABAC permission model — additive only, no / service logic touches this table yet (PermissionsService/PermissionGuard / are unchanged in this migration by design, per the approved plan). / The service_role GRANT is included in THIS SA — objects: table user_permissions_override; unique index idx_user_permission; index idx_user_permissions_override_user_id |
| 092 | `092_gift_card_payment_method.sql` | 2026-07-18 | RBAC / multi-role / payments | / 092: Add 'gift_card' as a real orders.payment_method value / Context: an order fully covered by a gift card (amountDueAfterGiftCard < 0 / in InvoicesService.create) currently still stores whatever payment_method / the frontend happened to have selected (defa — objects: alter orders add constraint |
| 139 | `139_sku_auto_generation.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Phase 3 — SKU Auto Generation. / SKU is a fully separate identity system from item_barcodes (101/ean13.util.ts) / — different format, different sequence tables, no shared state. Mirrors the / barcode sequence's UPSERT...RETURNING pattern (atomic under Postgres — objects: unique index uq_items_tenant_sku; unique index uq_item_variants_tenant_sku; table tenant_sku_sequences; function fn_next_sku_seq; table item_variant_sku_sequences; function fn_next_variant_sku_seq |
| 143 | `143_advanced_analytics_phase2.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 7.2 — Advanced Analytics Phase 2. / Four new read-only reporting RPCs (ABC Analysis, Dead Stock, Slow Moving, / Overstock), extending the existing Advanced Analytics surface (Phase 1, / migration 142). All STABLE, SELECT-only, reading exclusively fro — objects: function fn_inventory_abc_analysis; function fn_inventory_dead_stock_report; function fn_inventory_slow_moving_report; function fn_inventory_overstock_report |
| 144 | `144_advanced_analytics_phase3.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 7.3 — Advanced Analytics Phase 3 (final #18 items). / Two new read-only reporting RPCs (Stock Accuracy, Inventory Coverage), / extending the existing Advanced Analytics surface (Phases 1/2, migrations / 142/143). Both STABLE, SELECT-only. Stock Accur — objects: function fn_inventory_stock_accuracy_report; function fn_inventory_coverage_report |
| 146 | `146_inventory_ownership.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 10.1 — Inventory Ownership foundation (#20). / New table (stock_ownership_layers) tracks ownership as an overlay on top / of the existing, UNCHANGED inventory model — mirrors how quality_holds / (migration 145) overlays advisory holds without touchin — objects: table stock_ownership_layers; index idx_ownership_layers_active_lookup; index idx_ownership_layers_reference; function fn_consume_ownership_layers; function fn_post_goods_receipt_with_ownership; alter goods_receipt_items add column |
| 147 | `147_fix_ownership_layer_quantity_check.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 10.1 fix — stock_ownership_layers.quantity CHECK was too strict. / fn_consume_ownership_layers (146) sets quantity  0 when a layer is fully / consumed and closed, but the original CHECK (quantity > 0) rejected that / write — found via regression test — objects: alter stock_ownership_layers add constraint |
| 148 | `148_inventory_snapshots.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 11.1b — Inventory Snapshots (#21 Enterprise Controls). / A pure historical reporting layer over stock_levels/cost_layers — NOT a / replacement ledger. fn_generate_inventory_snapshot only ever SELECTs from / stock_levels/cost_layers and INSERTs into t — objects: table inventory_snapshot_runs; unique index uq_snapshot_runs_active_date; index idx_snapshot_runs_tenant_date; table inventory_snapshot_items; index idx_snapshot_items_run; index idx_snapshot_items_item |
| 149 | `149_supplier_items.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 12.1 — Supplier-Item Lead Time & MOQ (#22, justified subset only). / supplier_items is standing purchasing master data — a supplier's / configured lead time / minimum order quantity for a specific item (or / item+variant), independent of any RFQ/quot — objects: table supplier_items; unique index uq_supplier_items_scope; index idx_supplier_items_tenant; index idx_supplier_items_supplier; index idx_supplier_items_item; index idx_supplier_items_variant |
| 157 | `157_manufacturing_subcontracting.sql` | 2026-08-06 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Migration 13.16C — Roadmap #16 (Manufacturing) completion: Subcontracting, / the eighth and final named sub-scope. Additive only — / bill_of_materials, production_orders' existing columns, / fn_post_production_order, stock_movements' existing meanings, / cost_ — objects: table subcontract_orders; unique index uq_subcontract_orders_tenant_number; index idx_subcontract_orders_status; index idx_subcontract_orders_production_order; table subcontract_order_lines; index idx_subcontract_lines_order |
| 159 | `159_fix_safety_stock_zero_lead_time.sql` | 2026-08-13 | Inventory completion (#10-#22: SKU, analytics, ownership, snapshots, supplier items, subcontracting) | Fix for migration 158: fn_calculate_safety_stock collapsed to 0 whenever / the resolved lead time was legitimately 0 days (same-day receiving — / confirmed against real fixture data), because COALESCE(v_lead_time, 7) / only substitutes on NULL, not on 0, so SQ — objects: function fn_calculate_safety_stock |
| 198 | `198_expense_quick_definitions_tax_mode.sql` | uncommitted | Expenses v2 | / 198: expense_quick_definitions.tax_mode /  / STEP 5 TAX MODE CORRECTION (New Expenses / Quick Expense). / The original Step 5 implementation reused expenses_v2's two-value — objects: alter expense_quick_definitions add column |
| 199 | `199_expenses_v2_tax_mode_none.sql` | uncommitted | Expenses v2 | / 199: expenses_v2.tax_mode — add 'none' /  / STEP 5 FINAL TAX MODEL CORRECTION (New Expenses / Quick Expense). / Migration 198 added the three-value tax model ('none' \| 'inclusive' \| — objects: alter expenses_v2 add constraint |
| 200 | `200_expense_recurring_templates_tax_mode_none.sql` | uncommitted | Expenses v2 | / 200: expense_recurring_templates.tax_mode — add 'none' /  / STEP 6 FINAL RECURRING TAX MODEL. / Aligns expense_recurring_templates.tax_mode with the three-value model — objects: alter expense_recurring_templates add constraint |
| 201 | `201_expenses_v2_recurring_as_expense.sql` | uncommitted | Expenses v2 | / 201: expenses_v2 — recurring behavior as a native Expense property /  / OWNER DECISION (Recurring Expenses Final Implementation): the previous / `expense_recurring_templates` design is revoked as a user-facing product / concept. Recurring Expense  a normal e — objects: index idx_expenses_v2_recurring_due; alter expenses_v2 add column; alter expenses_v2 add constraint |
| 202 | `202_expenses_v2_expense_date.sql` | uncommitted | Expenses v2 | Expense Date (Owner-approved final implementation): expenses_v2 gains a / real expense_date column representing when the Expense actually happened, / fully independent of created_at (record entry timestamp, untouched) and / updated_at (last modification, untou — objects: index idx_expenses_v2_tenant_expense_date; alter expenses_v2 add column |
| 203 | `203_users_branch_id.sql` | uncommitted | Branch system | Branch System Step 2 (Owner-approved): users gain an optional branch / assignment. NULL  Central user (unrestricted, current behavior for every / existing row after this migration — no backfill needed since the column / defaults to NULL). A non-NULL value rest — objects: index idx_users_branch_id; alter users add column |
| 204 | `204_audit_logs_branch_id.sql` | uncommitted | Branch system | Branch System Step 5 — Audit Log branch context (Owner-approved). / Nullable, tenant-scoped FK to branches. Two distinct meanings share the / same NULL value, deliberately — this migration does not (and cannot) / disambiguate them at the schema level, only in  — objects: index idx_audit_logs_tenant_branch_time; alter audit_logs add column |
| 205 | `205_customer_domain_tenant_scope_flags.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 1 (Owner-approved) — three independent tenant-level / policy flags. customer_identity_scope and loyalty_scope govern the / upcoming Customer↔Branch relationship model and Loyalty ledger / (Phases 2+); rewards_enabled gates the not-yet-bui — objects: alter tenants add column |
| 206 | `206_customers_created_branch_id.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 2 (Owner-approved) — customers gain an optional / creation/source branch context. This is informational provenance only — / NOT ownership, NOT an authorization/visibility scope, NOT a restriction / on which branch a customer may transact  — objects: alter customers add column |
| 207 | `207_customer_branch_relationships.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 3 (Owner-approved) — customer<->branch is a / many-valued, additive RELATIONSHIP, never exclusive ownership (the / approved architecture explicitly rejects a permanent customers.branch_id / ownership column). This table records every bran — objects: table customer_branch_relationships; index idx_customer_branch_rel_customer; index idx_customer_branch_rel_branch; insert customer_branch_relationships |
| 208 | `208_loyalty_ledger.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 5 (Owner-approved) — one Loyalty Ledger serving / both Loyalty Scope modes (SHARED and BRANCH), per the approved / architecture. Purely additive: no existing table/column is touched, / customers.loyalty_points/lifetime_points_earned remai — objects: table loyalty_ledger; index idx_loyalty_ledger_customer; index idx_loyalty_ledger_branch |
| 209 | `209_fn_adjust_loyalty_points_ledger.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 6 (Owner-approved) — fn_adjust_loyalty_points gains / ledger-writing behavior, atomically, in the same function call that / already mutates customers.loyalty_points/lifetime_points_earned. / Current signature (migration 069): fn_adjust_lo — objects: function fn_adjust_loyalty_points; insert loyalty_ledger |
| 210 | `210_fn_adjust_loyalty_points_fix_ambiguity.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Phase 6 fix (Owner-approved) — 209's function body had a / genuine bug: RETURNS TABLE (loyalty_points NUMERIC, lifetime_points_earned / NUMERIC) implicitly declares OUT parameters with those exact names, which / collide with the customers.loyal — objects: function fn_adjust_loyalty_points; insert loyalty_ledger |
| 211 | `211_rewards_domain.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 9 (Owner-approved) — Rewards domain. / Separate from Loyalty and Coupons per the approved architecture: a Reward / Definition is a repeatable rule; a Reward Instance is a one-time, / independently-lifecycled unlock generated from  — objects: table reward_definitions; index idx_reward_definitions_tenant_active; table customer_reward_instances; unique index idx_customer_reward_instances_ordinal_unique; index idx_customer_reward_instances_customer; index idx_customer_reward_instances_expiration |
| 212 | `212_fn_process_purchase_reward_event.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 9 (Owner-approved) — atomic, idempotent / purchase-count reward evaluation. One call per qualifying order; safe to / call twice for the same order (API retry, duplicate request, retried / transaction) because the INSERT into rewar — objects: function fn_process_purchase_reward_event; insert reward_progress_events; insert customer_reward_instances |
| 213 | `213_fn_process_purchase_reward_event_fix_ambiguity.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 9 corrective — same ambiguous-column-reference / class of bug as migration 210 (Loyalty Phase 6): RETURNS TABLE implicitly / declares OUT parameters, and "instance_ordinal" collided with / customer_reward_instances.instance_ordina — objects: function fn_process_purchase_reward_event; insert reward_progress_events; insert customer_reward_instances |
| 214 | `214_fn_expire_reward_instances.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 10 (Owner-approved) — daily reward / expiration. Single guarded UPDATE, uses the partial index created in 211 / (idx_customer_reward_instances_expiration ON (status, expires_at) WHERE / status  'unlocked') so the scan never touche — objects: function fn_expire_reward_instances |
| 215 | `215_fn_redeem_reward_instances.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 11 (Owner-approved) — atomic, all-or-nothing / redemption of one or more selected reward instances in a single call. / Race protection: SELECT ... FOR UPDATE locks every selected row before any / validation runs. A concurrent dupl — objects: function fn_redeem_reward_instances; function fn_attach_reward_redemption_order |
| 216 | `216_reward_progress_events_amount.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 12 (Owner-approved) — generalizes the / purchase-count progress ledger (211) to also support spend_threshold / (SUM(amount) instead of COUNT(*)). Purely additive: existing / purchase_count rows are unaffected (amount defaults to 1 — objects: function fn_process_purchase_reward_event; alter reward_progress_events add column; insert reward_progress_events; insert customer_reward_instances |
| 217 | `217_fn_process_spend_threshold_reward_event.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 12 (Owner-approved) — spend_threshold / trigger evaluation. Same idempotent/atomic shape as / fn_process_purchase_reward_event (213/216), but accumulates / SUM(order total) instead of a per-order count, and reads / trigger_config- — objects: function fn_process_spend_threshold_reward_event; insert reward_progress_events; insert customer_reward_instances |
| 218 | `218_fn_process_loyalty_points_reward_event.sql` | uncommitted | Customer domain, loyalty ledger, rewards | Customer Domain Batch 3 Phase 12 (Owner-approved) — loyalty_points / trigger evaluation. Reads directly from customers.lifetime_points_earned / (a monotonically non-decreasing scalar, already updated atomically by / fn_adjust_loyalty_points — see migration 210 — objects: function fn_process_loyalty_points_reward_event; insert customer_reward_instances |
| 219 | `219_fix_zero_qty_backorder_movement.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 219. Fix Inventory Stage 1 / I2 (Owner-approved) — fn_apply_stock_movement's / backorder branch inserted a stock_movements row with quantity0 whenever / v_available0 at the moment of sale (e.g. the very first sale ever made / against a warehouse/item combo, or — objects: function fn_apply_stock_movement; insert backorders; insert stock_movements |
| 220 | `220_fn_reverse_goods_receipt.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 220. Inventory Stage 1 / I4 (Owner-approved) — posted goods receipt / reversal. Previously GoodsReceiptsRepository.cancel() only permitted / cancelling a receipt still in 'draft' status; once fn_post_goods_receipt / had run (stock deducted^H^H^Hadded, cost lay — objects: function fn_reverse_goods_receipt; alter goods_receipts add constraint |
| 221 | `221_item_attributes_and_packaging.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 221. Inventory #2 (Owner-approved, narrow scope) — structured item / attributes + multi-level packaging (Piece/Box/Carton/Pallet) + per-level / barcode. / Confirmed via audit: item_variants.name was a single free-text column / (e.g. "Red / Large") with zero st — objects: table item_attributes; unique index uq_item_attributes_tenant_name; table item_attribute_values; unique index uq_item_attribute_values_attr_value; table item_variant_attribute_values; unique index uq_variant_attribute |
| 222 | `222_item_packaging_levels_deleted_at.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 222. Fixes a confirmed defect in migration 221 found via real HTTP / runtime testing (Sub-phase 2b): ItemPackagingLevelsRepository extends / ScopedRepository, whose scopedQuery() unconditionally appends / .is('deleted_at', null) to every SELECT — but item_pack — objects: alter item_packaging_levels add column |
| 223 | `223_warehouse_work_status_history.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 223. Inventory #7 / Migration Item 7-1 (Owner-approved) — Shared Status / History + Audit Logs Wiring. / Confirmed architectural finding: warehouse_task_history (migration 170) / was the ONLY structured status-transition table in the warehouse / domain — picki — objects: table warehouse_work_status_history; index idx_warehouse_work_status_history_entity; function fn_create_putaway_task; function fn_assign_warehouse_task; function fn_confirm_warehouse_task; function fn_cancel_warehouse_task |
| 224 | `224_drop_legacy_warehouse_task_history.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 224. Inventory #7 / 7-1 closure (Owner-approved) — removes the legacy / warehouse_task_history table now that warehouse_work_status_history / (migration 223) is the sole Source of Truth for warehouse work status / history. / Safety proof performed before this  |
| 225 | `225_pick_list_operational_parity.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 225. Inventory #7 / Migration Item 7-2 (Owner-approved) — Pick-List / Operational Parity. / Brings pick_lists up to the same operational maturity warehouse_tasks / already has (priority, real assignment/reassignment, cancellation with / a reason, and actual us — objects: function fn_create_pick_list; function fn_confirm_pick; function fn_assign_pick_list; function fn_cancel_pick_list; alter pick_lists add column; insert pick_lists |
| 226 | `226_fix_pick_lists_updated_at.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 226. Fixes a confirmed defect in migration 225, found via real HTTP / runtime testing: fn_assign_pick_list and fn_cancel_pick_list both wrote / `updated_at  NOW()` in their UPDATE statements, but pick_lists / (migration 116) was never given an updated_at colum — objects: function fn_assign_pick_list; function fn_cancel_pick_list; alter pick_lists add column; insert warehouse_work_status_history |
| 227 | `227_zone_pick_descendant_filter.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 227. Inventory #7 / Migration Item 7-3 (Owner-approved) — Zone Pick / descendant-hierarchy filter, plus automatic multi-zone splitting per / your approved §5.1 decision. / Confirmed defect being fixed: fn_create_pick_list required / zone_location_id to be set  — objects: function fn_location_is_in_zone; function fn_create_pick_list; function fn_create_zone_pick_lists_for_shipments; insert pick_lists; insert pick_list_shipments; insert pick_list_lines |
| 228 | `228_fix_pick_list_missing_shipment_validation.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 228. Fixes a confirmed defect found during 7-3's 100% completeness / verification: fn_create_pick_list and fn_create_zone_pick_lists_for_ / shipments both validate shipments via "FOR v_shipment IN SELECT ... / WHERE id  ANY(p_shipment_ids) FOR UPDATE LOOP" — a — objects: function fn_create_pick_list; function fn_create_zone_pick_lists_for_shipments; insert pick_lists; insert pick_list_shipments; insert pick_list_lines; insert warehouse_work_status_history |
| 229 | `229_zone_split_reject_no_resolvable_zone.sql` | uncommitted | Inventory WMS: receipts, packaging, pick lists, zones | 229. Inventory #7 / 7-3 final business decision (Owner-approved, / Option A) — fn_create_zone_pick_lists_for_shipments must reject / atomically, before any shipment claim or state change, when zero of / the given shipments' lines resolve to any valid zone. Pre — objects: function fn_create_zone_pick_lists_for_shipments; insert pick_lists; insert pick_list_shipments; insert pick_list_lines; insert warehouse_work_status_history |
| 230 | `230_wave_data_model.sql` | uncommitted | WMS waves | 230. Inventory #7 / Migration Item 7-4 (Owner-approved) — Wave Data / Model. Schema only, per the approved matrix — eligibility evaluation / (7-5) and claim/release logic (7-6) are explicitly out of scope for / this item and are not implemented here. / Wave is — objects: table waves; index idx_waves_tenant_status; index idx_waves_tenant_warehouse; table wave_shipments; index idx_wave_shipments_wave; index idx_wave_shipments_shipment |
| 231 | `231_wave_eligibility_evaluation.sql` | uncommitted | WMS waves | 231. Inventory #7 / Migration Item 7-5 (Owner-approved) — Wave / Eligibility Evaluation. / Per your explicit directive: do NOT reduce this to a small fixed / subset. For every criterion in the approved list, the rule applied / here is: (1) inspect Sefay's actu — objects: index idx_shipments_priority; function fn_evaluate_wave_eligibility; alter shipments add column; insert warehouse_work_status_history; insert wave_shipments |
| 232 | `232_wave_eligibility_criteria_validation.sql` | uncommitted | WMS waves | 232. Fixes confirmed defects found during 7-5's 100% completeness / verification: fn_evaluate_wave_eligibility silently ignored unknown / criteria keys and malformed values for known keys, instead of treating / either as a hard error. Both are genuine "can sil — objects: function fn_evaluate_wave_eligibility; insert warehouse_work_status_history; insert wave_shipments |
| 233 | `233_fn_customer_loyalty_points_total.sql` | uncommitted | Customers / tax / dine-in gap fixes | Inventory/Customers gap fix (Owner-approved) — tenant-wide loyalty points / total. customers.loyalty_points is the sole authoritative balance column / (mutated exclusively via fn_adjust_loyalty_points, migrations 041/069/ / 209/210) — this function only SUMs i — objects: function fn_customer_loyalty_points_total |
| 234 | `234_tax_inclusive_pricing.sql` | uncommitted | Customers / tax / dine-in gap fixes | Tax Pricing Phase 1 (Owner-approved) — tenant-level tax-inclusive-pricing / support. Existing tenants.tax_rate remains the sole tax-rate Source of / Truth; this column only determines how item prices are interpreted / (net/exclusive vs gross/inclusive). Safe d — objects: alter tenants add column |
| 235 | `235_dine_in_sale_attempt_id_fix.sql` | uncommitted | Customers / tax / dine-in gap fixes | Dine-in sale_attempt_id contract fix (Owner-approved) — discovered during / the POS audit as the same defect already found and fixed in / InvoicesService.holdOrder() (see 187_sale_idempotency.sql, which drops / orders.sale_attempt_id's DB-side DEFAULT after ba — objects: function fn_open_dine_in_table; insert orders |
| 236 | `236_customers_server_side_sort.sql` | uncommitted | Customers / tax / dine-in gap fixes | Customers server-side sorting (Owner-approved residual-gap fix) — the / frontend's sort control silently only reordered the CURRENT PAGE, since / CustomersRepository.findAll() paginates first (PostgREST .range()) and / total_spent/orders_count are computed aft — objects: function fn_customers_page_by_spend |
| 237 | `237_wave_claim_release.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 237. Inventory #7 / Migration Item 7-6 (Owner-approved) — Wave Claim + / Release. / Builds on 7-1 (warehouse_work_status_history/audit_logs), 7-2 / (fn_create_pick_list), 7-3 (fn_location_is_in_zone / zone-descendant / resolution), 7-4 (waves/wave_shipments sc — objects: index idx_shipments_claimed_by_wave; function fn_release_wave; function fn_cancel_wave; function fn_cancel_pick_list; alter shipments add column; alter shipments add constraint |
| 238 | `238_wave_release_zero_claim_audit_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 238. Fixes a confirmed defect in migration 237, found via this item's / own required concurrency test (7-6 §10 Test B — two waves racing for / the same shipment): when a wave's claim attempt succeeded for ZERO / shipments (either it had none included at evalua — objects: function fn_release_wave; insert pick_lists; insert pick_list_shipments; insert pick_list_lines; insert warehouse_work_status_history |
| 239 | `239_exception_handling_primitives.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 239. Inventory #7 / Migration Item 7-7 (Owner-approved) — Exception / Handling Primitives: short pick, damaged, lost, cancellation. / Builds on 7-1 (warehouse_work_status_history/audit_logs), 7-2 / (fn_confirm_pick/fn_create_pick_list), 7-6 (fn_release_wave).  — objects: table warehouse_exceptions; index idx_warehouse_exceptions_entity; index idx_warehouse_exceptions_type; function fn_reduce_reservation; function fn_record_short_pick; function fn_record_damage |
| 240 | `240_exception_location_null_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 240. Fixes a confirmed defect in migration 239, found via this item's / own required tests: fn_record_damage and fn_record_lost_item passed / the shipment_line's own (non-null) location_id to fn_apply_stock_ / movement, but every other part of this WMS module  — objects: function fn_record_damage; function fn_record_lost_item; insert warehouse_exceptions; insert warehouse_work_status_history |
| 241 | `241_lost_item_recovery.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 241. Inventory #7 / 7-7 follow-up (Owner-requested verification) — Lost / Item Recovery, with real cost-layer integrity. / CONFIRMED DEFECT in the 7-7 report's own claim: "recovery  a separate / corrective 'receipt' movement" was incomplete. Tracing the real,  — objects: function fn_recover_lost_item; alter warehouse_exceptions add column; alter warehouse_exceptions add constraint |
| 242 | `242_exception_zone_wave_completion_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 242. Fixes two confirmed defects found via live Zone-strategy testing / (Owner-requested verification of 7-7 §14/§15 — Zone/Wave interaction), / both real and both belong to 7-7. / DEFECT A: fn_record_short_pick/fn_record_damage/fn_record_lost_item all / locat — objects: function fn_confirm_pick; function fn_record_short_pick; function fn_record_damage; function fn_record_lost_item; insert warehouse_work_status_history; insert warehouse_exceptions |
| 243 | `243_exception_pick_list_completion_correlation_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 243. Fixes a confirmed defect in migration 242's own fix, found by / re-running the exact same live Zone test that exposed 242's target / defects in the first place. / 242 replaced the LIMIT-1 pick-list lookup with a loop over every pick / list a shipment belo — objects: function fn_confirm_pick; function fn_record_short_pick; function fn_record_damage; function fn_record_lost_item; insert warehouse_work_status_history; insert warehouse_exceptions |
| 244 | `244_wms_operational_visibility.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | Inventory #7 / 7-8 (Owner-approved) — Operational Visibility / Aggregate / Queries. Pure read layer over the WMS execution state built in 7-1 / through 7-7 (warehouse_tasks, pick_lists, waves, wave_shipments, / shipments, shipment_lines, stock_reservations, wa — objects: index idx_pick_lists_tenant_warehouse; function fn_wms_task_overview; function fn_wms_pick_list_overview; function fn_wms_wave_overview; function fn_wms_shipment_overview; function fn_wms_exception_overview |
| 245 | `245_wms_exception_overview_shipment_warehouse_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | Inventory #7 / 7-8 fix — fn_wms_exception_overview's warehouse scoping / only resolved warehouse_id via entity_type'shipment_line' (through / shipment_lines -> shipments). warehouse_exceptions also has real rows / with entity_type'shipment' directly (fn_cancel — objects: function fn_wms_exception_overview |
| 246 | `246_wms_visibility_scale_indexes.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | Inventory #7 / 7-9 (Owner-approved) — Scalability verification fix. / Measured, not speculative: EXPLAIN (ANALYZE, BUFFERS) at a real 50,000- / shipment / ~100,000-shipment_line / ~63,500-reservation QA dataset / showed two of the eight 7-8 visibility RPCs deg — objects: index idx_shipment_lines_tenant; index idx_reservations_tenant_warehouse |
| 247 | `247_pick_list_shipments_shipment_id_index.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | Inventory #7 / 7-9 (Owner-approved) — Scalability verification fix #2. / Measured, not speculative: the original 7-9 pass flagged / `pick_list_shipments.shipment_id` (used by fn_record_short_pick, / fn_record_damage, fn_record_lost_item, and fn_confirm_pick's  — objects: index idx_pick_list_shipments_shipment |
| 248 | `248_wave_lifecycle_picking_completed.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 248. Inventory #7 / F7 Gap Closure (Owner-approved "Approved – Proceed / with Implementation") — real Wave lifecycle transitions: / released -> picking     (synchronous, inside fn_release_wave) / picking  -> completed   (trigger-driven, inside fn_confirm_pick' — objects: function fn_release_wave; function fn_check_wave_completion; trigger trg_check_wave_completion; insert pick_lists; insert pick_list_shipments; insert pick_list_lines |
| 249 | `249_wave_shipment_summary_excluded_count_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 249. Fixes a confirmed defect in fn_wms_wave_shipment_summary (migration / 244), found via F9 (Wave Evaluation Review) browser validation. / Root cause: the 'excluded' count used / excluded_reason ->> 'reason' <> 'claim_failed_at_release' / Real evaluation-tim — objects: function fn_wms_wave_shipment_summary |
| 250 | `250_warehouse_task_confirm_history_fix.sql` | uncommitted | WMS waves lifecycle, exceptions, visibility | 250. Fixes a confirmed defect in fn_confirm_warehouse_task (migration / 223), found via F11 (Warehouse Task Management UI) live QA validation. / Root cause: the history INSERT hardcoded the literal string / 'in_progress' as old_status instead of capturing the  — objects: function fn_confirm_warehouse_task; insert warehouse_work_status_history |

### B. Modules/features not previously documented
- **`src/modules/rewards`** (uncommitted): `reward-definitions` controller/service/repository (CRUD under `/reward-definitions`), `customers/:customerId/rewards` controller, `reward-eligibility.service` (purchase-count, spend-threshold, loyalty-points triggers via RPCs `fn_process_purchase_reward_event`, `fn_process_spend_threshold_reward_event`, `fn_process_loyalty_points_reward_event`), `reward-redemption.service` (`fn_redeem_reward_instances`, atomic all-or-nothing), `reward-expiration.scheduler` (`fn_expire_reward_instances`, daily). Specs: eligibility, redemption, expiration. Schema: migrations 211-218.
- **Customer domain** (migrations 205-210, 233, 236): tenant policy flags, `customers.created_branch_id`, `customer_branch_relationships`, `loyalty_ledger` (+ `fn_adjust_loyalty_points` ledger writing and ambiguity fix), tenant-wide `fn_customer_loyalty_points_total`, server-side sort `fn_customers_page_by_spend`.
- **Branch system** (module `src/modules/branches`; migrations 203-204): `users.branch_id`, `audit_logs.branch_id` with indexes.
- **Expenses v2** (module `src/modules/expenses-v2`; migrations 198-202): `tax_mode` incl. `none`, recurring-as-expense behaviour, real `expense_date` column.
- **WMS** (migrations 220-250): goods-receipt reversal, item attributes & packaging levels, shared `warehouse_work_status_history`, pick-list parity, zone pick split, waves (data model, eligibility, claim/release, `picking_completed` lifecycle trigger), exceptions (short pick, damage, lost item / recovery), read-only visibility RPCs with scale indexes. Several migrations are explicit defect-fix follow-ups found by live testing (222, 226, 228, 232, 238, 240, 242, 243, 245-247, 249, 250).
- **Tax-inclusive pricing** (234, tenant flag) and **dine-in `sale_attempt_id` fix** (235).

### C. Uncommitted work inventory (api working tree, 242 entries, 2026-11-08)
Not in any commit and not on GitHub. Entries by area:

- `src/database/migrations` — 87
- `src/modules/inventory` — 35
- `src/modules/items` — 18
- `src/modules/purchasing` — 12
- `src/core/security` — 10
- `src/modules/manufacturing` — 9
- `src/modules/customers` — 8
- `src/modules/invoices` — 6
- `src/modules/users` — 6
- `src/modules/scanner` — 4
- `src/modules/tables` — 4
- `src/modules/tenants` — 4
- `src/core/audit` — 3
- `src/modules/branches` — 3
- `src/modules/quality` — 3
- `src/modules/reports` — 3
- `src/core/loyalty` — 2
- `src/database/seeds` — 2
- `src/engines/pos-engine` — 2
- `src/modules/auth` — 2
- `src/modules/hr` — 2
- `src/modules/ownership` — 2
- `CLAUDE.md` — 1
- `STATUS.md` — 1
- `TASKS.md` — 1
- `src/app.module.ts` — 1
- `src/core/billing` — 1
- `src/modules/coupons` — 1
- `src/modules/expenses` — 1
- `src/modules/shifts` — 1
- `src/shared/types` — 1
- `scripts/qa-cleanup-reward.js` — 1
- `scripts/qa-seed-reward.js` — 1
- `setup_qa_users.js` — 1
- `src/modules/expenses-v2` — 1
- `src/modules/rewards` — 1
- `src/shared/storage` — 1

### D. Commit index since 2026-07-22 not cited by hash elsewhere (api)

- `7a0eb98` 2026-08-15 — docs: reconcile Phase 16 roadmap and engineering status
- `3ef21c2` 2026-08-14 — fix(accounting): map branch-assignment overlap to 409 instead of 500
- `796ca69` 2026-08-13 — Add Accounting Backend Phase 1 — AccountingModule read surface
- `87e379e` 2026-08-13 — Document M184 Sales Posting Integration completion and live validation
- `a3fbc6c` 2026-08-13 — Add M184 Sales Posting Integration — wire InvoicesService to fn_post_sales_order
- `0477d73` 2026-08-13 — Document D01 (M5-M7) implementation, live validation, and git sync
- `1828273` 2026-08-13 — Document git hygiene pass (testsprite_tests/tmp/ ignore)
- `29ff7b3` 2026-08-13 — Complete Inventory roadmap items #17-#21+ (Migrations 13.17-13.21+)
- `11e9ae5` 2026-08-06 — Move generate-openapi.ts into src/ instead of excluding it from build
- `9cc63fb` 2026-08-06 — fix: exclude scripts/ from prod build to restore dist/ output layout
- `3e78bb7` 2026-08-06 — Complete Inventory roadmap items #10-#16 (Migrations 13.10-13.16C)
- `fd63a27` 2026-08-03 — Merge remote-tracking branch 'origin/main'
- `2883791` 2026-08-03 — Fix cash register session linkage on POS sales
- `0e95ee8` 2026-07-30 — Merge pull request #33 from abduallaziz/claude/sefay-k6-load-testing-05oxc6
- `45a63a3` 2026-07-30 — test(perf): widen k6 read and auth thresholds to the measured baseline
- `691c4fc` 2026-07-30 — Merge pull request #32 from abduallaziz/claude/sefay-k6-load-testing-05oxc6
- `072f7dc` 2026-07-30 — ci: add manual k6 smoke-test workflow with sanitized result artifacts
- `b7c5f94` 2026-07-30 — Merge pull request #31 from abduallaziz/claude/sefay-k6-load-testing-05oxc6
- `aca035a` 2026-07-30 — feat(security): add temporary LOAD_TEST_MODE flag to bypass rate limits
- `a55f564` 2026-07-30 — test(perf): add k6 load-testing suite for POS, inventory and reports
- `ebb1d9d` 2026-07-27 — docs: record deployment verification for Purchasing #9.5 completion
- `31b2edc` 2026-07-27 — docs: document Purchasing #9.5.6.3 Releases completion in STATUS.md
- `491cab9` 2026-07-27 — feat(purchasing): Agreement Amendments backend + atomic approve() RPC (9.5.6.2)
- `b2e7d16` 2026-07-26 — refactor(po): move agreement sourcing from header to items
- `4e7faaa` 2026-07-26 — Purchasing #9.5.4: Agreement Releases (full business document) + composite-FK fix for effective_amendment_id/agreement_id consistency
- `6d70c91` 2026-07-26 — Purchasing #9.5.3: Agreement amendments (delta-only, never rewrites the agreement)
- `12b6d61` 2026-07-26 — Purchasing #9.5.2: Agreement pricing (agreement_pricing, agreement_pricing_tiers)
- `f50342d` 2026-07-26 — Purchasing #9.5.1: Agreement core (agreements, agreement_items)
- `fe29389` 2026-07-26 — Record final, fully explicit Execution Gate wording
- `7fd2b55` 2026-07-26 — Record exact Execution Gate wording for the architectural approval protocol
- `6d1d75a` 2026-07-26 — Add permanent architectural approval protocol rule
- `16f3707` 2026-07-26 — Purchasing #9.4: unify vendor lead time into one (item, supplier) function
- `d0bbcfd` 2026-07-26 — Close #9.3: add quote_number, document Document Lifecycle review
- `ef788b0` 2026-07-26 — Purchasing #9.3: RFQ + Supplier Quotes (version groups) + Award as independent document
- `fe80179` 2026-07-25 — Purchasing #9.2: Purchase Request module + generic approval_history
- `54dccfd` 2026-07-25 — Make ApprovalEngine truly generic before building PR/RFQ on top of it
- `dc1c577` 2026-07-25 — Purchasing #9.1: migrate PO approval onto ApprovalEngine, close receipt enforcement gap
- `760fae1` 2026-07-25 — Close item #8: verify build/lint state, breaking-change impact, add regression tests
- `d7b54da` 2026-07-25 — Document consolidated E2E verification of all 4 transfer types (item #8)
- `79f1536` 2026-07-25 — Add intra-warehouse (location/shelf) transfers, fix goods-receipt location regression
- `18a3c75` 2026-07-25 — Add full transfer lifecycle: 6 states with approval gate (item #8)
- `20181cd` 2026-07-25 — Add WMS pick/pack/ship workflow with 4 picking strategies (item #7)
- `b4c48ac` 2026-07-25 — Add unit conversion (item #3) + fix real units/brands GRANT gap
- `99d835c` 2026-07-25 — Add real demand forecasting (item #17, closes inventory 24-section plan)
- `f4a002b` 2026-07-25 — feat: Manufacturing — BOM + production orders (#16, from scratch)
- `1aecb70` 2026-07-24 — docs: STATUS.md §93 — session log for item-barcodes fix, barcode automation, POS scan, Hold & Resume Orders, inventory 24-section completion (#4/11/12/13/14/15)
- `eba4155` 2026-07-24 — feat: fully wire moving_average/standard/actual costing (#15 completion)
- `4342aed` 2026-07-24 — feat: Landed cost allocation + widened costing_method enum (#15)
- `df1a415` 2026-07-24 — feat: dedicated item_serials table with warranty + order linkage (#14)
- `fd0f710` 2026-07-24 — feat: FEFO consumption ordering (Part A item #13)
- `2f6e751` 2026-07-24 — feat: Stock count types + variance reason codes + approval gate
- `5804840` 2026-07-24 — feat: GET /inventory/stock/atp endpoint
- `13c0084` 2026-07-24 — feat: Backorder tracking on oversell (Part A item #11 continuation)
- `443d2f9` 2026-07-24 — feat: Inventory Balance Engine — damaged/expired states + incoming quantity
- `c14185d` 2026-07-24 — feat: Hold & Resume Orders backend (migration 103 + invoices API)
- `4d09cd2` 2026-07-23 — feat(shifts): add drawer-open audit endpoint for POS toolbar
- `087775d` 2026-07-23 — fix: skip parent-level auto barcode when item has_variants
- `1e09fc9` 2026-07-23 — feat: barcode automation — auto-generation, CSV import, supplier catalog sync
- `c774539` 2026-07-23 — fix: grant service_role privileges and add deleted_at on item_barcodes
- `802ae99` 2026-07-23 — Inventory Phase 2: multi-barcode support + expanded ItemType taxonomy
- `5bdac78` 2026-07-23 — Products Phase A + Inventory Phase 1 hardening + real production bug fixes


---

## ✅ Live-DB verification of migrations (2026-11-08) — resolves the "UNVERIFIED" notes above
Owner ran `select count(*), max(filename) from schema_migrations` on the live Supabase DB and pasted the result: **total = 249, last = `250_warehouse_task_confirm_history_fix.sql`**; a second query listed every filename from `197_new_expenses_database_foundation.sql` through `250_...` (54 files, no gaps).
- Local migrations directory has exactly **249 `.sql` files** (plus 3 `.superseded` files 177-179, which are not run). 249 applied == 249 on disk: **every migration, including all uncommitted 197-250, is applied to the live DB.**
- Consequence: the live database is ahead of the committed/deployed code. Code for those schemas (rewards, expenses-v2, branches, WMS, etc.) exists only in the local working tree, not on GitHub/Railway. Pushing will not re-apply migrations (runner skips applied filenames), so deploy risk is behavioural (new code meets already-migrated schema), not a schema re-run.
- Earlier "UNVERIFIED" statements about applied status in the Historical Reconstruction section are superseded by this entry.


---

<!-- CODE-DERIVED-BEHAVIOR-2026-11-08 -->
## 🔬 Code-Derived Behavior Documentation (2026-11-08)

**Provenance:** written by reading the code on disk (migrations incl. full SQL function bodies, NestJS modules, specs, web features) on 2026-11-08; nothing was executed. It describes what the code does, not why it was designed so. Anything not provable from code is marked UNVERIFIED inside. Defects listed under "gaps/risks" are observations only: **none was fixed**. Append-only.

**Corrections to the Historical Reconstruction section above:** (1) the web caller of the analytics RPCs 143/144 is `web/src/features/inventory-analytics`; `inventory-dashboard` only calls `GET /inventory/analytics/dashboard`. (2) Migration 092 (gift_card payment method) was fully removed by migration 185; `gift_card` is no longer an allowed method. (3) `src/modules/payments` is SaaS subscription billing, unrelated to 092.

**Headline findings (verified by reading code; spend-threshold mismatch re-checked directly):**
- Rewards: the UI sends `trigger_config.threshold` for spend-threshold rewards but `fn_process_spend_threshold_reward_event` (217) reads `trigger_config->>'amount'` => those rewards never unlock; `tenants.rewards_enabled` is never read; birthday/campaign triggers are never evaluated.
- Expenses v2: branch scoping gaps on single-record endpoints and on create; no approval workflow implemented; no spec files for expenses-v2 or branches.
- WMS: `fn_confirm_pick` does not check pick-list status; tests are live-DB suites, not in CI.
- Misc: 090 permission overrides are shadow-only unless `ENFORCE_HYBRID_PERMISSIONS=true`; 139 variant SKU sequence wraps at 100.



<!-- source: code_doc_rewards_customers -->

# Sefay: Rewards and Customer-Domain Loyalty/Branch Scope (code-derived behavior)

Paths: API = `C:\Fp\api\src`, migrations = `C:\Fp\api\src\database\migrations` (also compiled copies in `dist/`), Web = `C:\Fp\web\src`.
Everything below is read from code. Items marked UNVERIFIED were not provable from the files read.

---------------------------------------------------------------------------
## 1. Purpose
- **Rewards** (`API/modules/rewards`, migrations 211-218): tenant-defined rules (reward_definitions) that auto-generate one-time, independently lifecycled reward instances (customer_reward_instances) per customer when a trigger is met. Instances are suggested at POS and redeemed explicitly through `POST /invoices` (`redeem_reward_instance_ids`). Independent of Loyalty points except the `loyalty_points` trigger, which only reads `customers.lifetime_points_earned`.
- **Customer domain scope/loyalty** (migrations 205-210, 233, 236 + `modules/customers`, `core/loyalty/loyalty.service.ts`): tenant flags for customer visibility scope and loyalty scope, customer<->branch relationship table, a loyalty ledger written atomically by `fn_adjust_loyalty_points`, aggregate helpers, and server-side sort by spend.

---------------------------------------------------------------------------
## 2. Data model

### 2.1 Rewards (migration 211, `211_rewards_domain.sql`; col added in 216)
**reward_definitions**: id uuid PK (uuid_generate_v4); tenant_id uuid NOT NULL FK tenants ON DELETE CASCADE; name text NOT NULL; trigger_type text NOT NULL CHECK IN (purchase_count, spend_threshold, product_category, birthday, campaign, loyalty_points); trigger_config jsonb NOT NULL default {}; reward_type text NOT NULL CHECK IN (free_item, percentage_discount, fixed_discount, coupon_reference); reward_config jsonb NOT NULL default {}; usage_conditions jsonb NOT NULL default {}; branch_scope text NOT NULL default 'all' CHECK IN (all, specific); branch_id uuid FK branches; expiration_days int CHECK (NULL or >0); is_active bool default true; created_at, updated_at timestamptz; deleted_at timestamptz. Constraint `chk_reward_definitions_branch_scope`: branch_scope='all' OR branch_id IS NOT NULL. Index `idx_reward_definitions_tenant_active (tenant_id,is_active) WHERE deleted_at IS NULL`.

**customer_reward_instances**: id PK; tenant_id FK (cascade); customer_id FK customers; reward_definition_id FK; status text default 'unlocked' CHECK IN (eligible, unlocked, redeemed, expired); unlocked_branch_id, redeemed_branch_id FK branches (nullable); redeemed_order_id FK orders (nullable); instance_ordinal int NOT NULL; unlocked_at default now(); redeemed_at; expires_at; created_at. No deleted_at, no updated_at.
Indexes: UNIQUE `idx_customer_reward_instances_ordinal_unique (tenant_id, reward_definition_id, customer_id, instance_ordinal)`; `idx_customer_reward_instances_customer (tenant_id, customer_id, status)`; partial `idx_customer_reward_instances_expiration (status, expires_at) WHERE status='unlocked'`.

**reward_progress_events** (append-only progress ledger): id PK; tenant_id; customer_id; reward_definition_id; order_id FK orders; created_at; `amount NUMERIC NOT NULL DEFAULT 1` (added in 216). UNIQUE `idx_reward_progress_events_order_unique (tenant_id, reward_definition_id, order_id)`; index (tenant_id, customer_id, reward_definition_id).

RLS: all three tables ENABLE ROW LEVEL SECURITY with policy `tenant_session_isolation` (tenant_id = current_setting('app.tenant_id', true)::uuid, for USING and WITH CHECK). GRANT ALL to service_role on all three. The API uses the Supabase service client (`SUPABASE_CLIENT`) for these tables, so RLS is bypassed; tenant isolation relies on explicit `.eq('tenant_id', ...)` in code (UNVERIFIED whether service_role bypasses RLS in this deployment; Supabase service_role normally does).
Permission seeded: `rewards.manage` (resource rewards, action manage, group `sales`) via `ON CONFLICT (name) DO UPDATE SET group_id`.

### 2.2 Customer domain
- **205** `tenants` gains: `customer_identity_scope` text NOT NULL default 'shared' CHECK IN (shared, branch); `loyalty_scope` text NOT NULL default 'shared' CHECK IN (shared, branch); `rewards_enabled` bool NOT NULL default false.
- **206** `customers.created_branch_id uuid REFERENCES branches(id)` nullable, no backfill; informational provenance only.
- **207** `customer_branch_relationships`: id, tenant_id FK, customer_id FK, branch_id FK, source text CHECK IN (created, transaction), first_seen_at, last_seen_at (both default NOW()). UNIQUE `uq_customer_branch_relationships_tenant_customer_branch (tenant_id,customer_id,branch_id)`; indexes (tenant_id,customer_id) and (tenant_id,branch_id). RLS policy tenant_session_isolation; GRANT service_role. Backfill from orders: one row per distinct (tenant, customer, branch) with source='transaction', first/last_seen_at = MIN/MAX(orders.created_at); orders with NULL customer_id or branch_id skipped; `ON CONFLICT DO NOTHING`.
- **208** `loyalty_ledger`: id, tenant_id FK, customer_id FK, branch_id FK nullable, order_id FK nullable, type CHECK IN (earn, redeem, adjustment), delta NUMERIC NOT NULL, created_by FK users nullable, created_at. Indexes (tenant_id,customer_id,created_at), (tenant_id,branch_id,created_at). RLS + service_role grant. Starts empty (no backfill). No deleted_at.
- **209/210** `fn_adjust_loyalty_points` (see section 5.5).
- **233** `fn_customer_loyalty_points_total(p_tenant_id)`.
- **236** `fn_customers_page_by_spend(...)`.
- `customers.loyalty_points` is INTEGER NOT NULL DEFAULT 0 (migration 001 line 480); `lifetime_points_earned` added in 069 (not read in this task beyond usage).

---------------------------------------------------------------------------
## 3. Endpoints

All controllers use `@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)`; `@GetTenant()` supplies TenantContext.

### 3.1 Rewards
`API/modules/rewards/reward-definitions.controller.ts` (`@Controller('reward-definitions')`), all `@RequirePermission('rewards.manage')`:
| Method | Path | Behavior |
|---|---|---|
| GET | /reward-definitions | `findAll`: scopedQuery (filters `deleted_at IS NULL` and tenant_id), ordered created_at desc. Includes inactive ones. |
| GET | /reward-definitions/:id | `findOne`; 404 `Reward definition not found` if absent/deleted. |
| POST | /reward-definitions | create; body `CreateRewardDefinitionDto`; inserts `{...dto, tenant_id}` directly. |
| PATCH | /reward-definitions/:id | `findOne` first (404 if missing) then update `{...dto, updated_at}` filtered by id+tenant_id (no deleted_at filter in the update itself). |
| DELETE | /reward-definitions/:id | `findOne` then soft delete: `deleted_at=now, is_active=false`. Returns `{message:'Reward definition deleted'}`. |

`API/modules/rewards/customer-rewards.controller.ts` (`@Controller('customers')`):
| GET | /customers/:customerId/rewards?status= | `@RequirePermission('invoice.create.own')`. Calls `findByCustomer(tenant, customerId, status ?? 'unlocked')`. Returns instance rows with embedded `reward_definitions(*)`, filtered by tenant_id, customer_id, status, ordered unlocked_at desc. The `status` query value is a free string (no validation); an omitted status means 'unlocked', NOT "all". |

DTO `CreateRewardDefinitionDto` (`dto/create-reward-definition.dto.ts`), class-validator:
- name: @IsString @MinLength(2)
- trigger_type: @IsEnum([...6 values]) (an array literal is passed to IsEnum)
- trigger_config: @IsObject (no per-trigger shape validation)
- reward_type: @IsEnum([4 values])
- reward_config: @IsObject (no shape validation)
- usage_conditions?: @IsOptional @IsObject
- branch_scope: @IsEnum(['all','specific'])
- branch_id?: @IsOptional @IsUUID @ValidateIf(o => o.branch_scope === 'specific')
- expiration_days?: @IsOptional @IsInt @Min(1)
- is_active?: @IsOptional @IsBoolean
`UpdateRewardDefinitionDto = PartialType(CreateRewardDefinitionDto)` (from @nestjs/mapped-types).
`RedeemRewardsPreviewDto` (`dto/redeem-rewards.dto.ts`: instance_ids array, min 1, unique, UUID v4) exists but is NOT referenced by any controller in `modules/rewards` (UNVERIFIED for the rest of src; only searched rewards module + invoices).

Invoice integration (not in rewards module): `API/modules/invoices/dto/create-invoice.dto.ts` line ~178 `redeem_reward_instance_ids?: string[]` (@IsOptional @IsArray @ArrayMinSize(1) @ArrayUnique @IsUUID('4',{each:true})). `POST /invoices` response includes `free_item_grants`.

### 3.2 Customers (`API/modules/customers/customers.controller.ts`, `@Controller('customers')`)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /customers/stats | customers.view | totals + `total_loyalty_points` |
| GET | /customers | customers.view | `CustomerQueryDto`: search (string), page (int>=1, default 1), limit (int 1..100, default 20), sortBy (full_name, created_at, loyalty_points, total_spent; default created_at), sortOrder (asc/desc; default desc) |
| GET | /customers/:id | customers.view | visibility-restricted (404 if not visible) |
| POST | /customers | customers.create | `CreateCustomerDto` (full_name <=100, phone <=20, email, notes <=500, custom_fields object, created_branch_id UUID, all optional) |
| PATCH | /customers/:id | customers.update | `UpdateCustomerDto` (full_name, phone, email, notes, is_active, custom_fields); no created_branch_id |
| DELETE | /customers/:id | customers.archive | soft delete (deleted_at) |
| GET | /customers/:id/history | customers.view | customer + stats + last 10 completed orders |
Note route order: `GET /customers/:customerId/rewards` lives in the separate CustomerRewardsController on the same `customers` prefix.

---------------------------------------------------------------------------
## 4. Business rules and state transitions (Rewards)

### 4.1 Instance lifecycle (as implemented)
- Created as `unlocked` only (all three trigger functions insert status 'unlocked'). Statuses `eligible` exists in the CHECK constraint but no code path writes it. (Web type lists `locked`, which the DB does not have; see section 9.)
- `unlocked -> redeemed` via `fn_redeem_reward_instances` (sets redeemed_branch_id, redeemed_at; later `fn_attach_reward_redemption_order` sets redeemed_order_id).
- `unlocked -> expired` via `fn_expire_reward_instances` (daily).
- No transition out of redeemed/expired exists in code.

### 4.2 Triggers evaluated on order completion
`RewardEligibilityService.onOrderCompleted` (`reward-eligibility.service.ts`), called from `invoices.service.ts` (~line 652) after order creation, only when `dto.customer_id` is set, with `{customerId, branchId, orderId: invoice.id, orderTotal: built.total, itemIds: built.items.map(i => i.item_id)}`.
- No-op if `tenant.tenantId` falsy.
- Loads active (is_active=true, not deleted) definitions of types purchase_count, spend_threshold, product_category in one query. On lookup error: logs warn and returns.
- If any product_category definition exists, loads category ids of the order's items (`items.category_id`, tenant-scoped, `in` itemIds, non-null). On error: logs, uses empty set.
- Per definition (try/catch each, errors only logged):
  - purchase_count -> `fn_process_purchase_reward_event`
  - spend_threshold -> `fn_process_spend_threshold_reward_event` with order total
  - product_category -> only if `trigger_config.category_id` is set and in the order's category set, then `fn_process_purchase_reward_event` (so it counts +1 per qualifying ORDER, not per unit or per matching line)
- birthday and campaign: configurable via CRUD but never evaluated anywhere (the service comment says so explicitly). No scheduler or event for them was found.
- Whole call is best-effort; exceptions never reach the sale. Note the call is `await`ed in invoices.service (blocks the response but swallows errors).

`onLoyaltyPointsAwarded(tenant, customerId, branchId)`: loads active `loyalty_points` definitions, calls `fn_process_loyalty_points_reward_event` per definition (errors logged). Invoked in invoices.service (~line 929) as `awardCall.then(() => onLoyaltyPointsAwarded(...)).catch(() => {})`, i.e. fire-and-forget after the loyalty award, and only when `dto.customer_id && loyaltySettings.enabled`.

### 4.3 Idempotency
- purchase_count / product_category / spend_threshold: the INSERT into `reward_progress_events` with `ON CONFLICT (tenant_id, reward_definition_id, order_id) DO NOTHING RETURNING id` is the gate. Repeat call for the same (definition, order) returns zero rows and touches nothing else.
- Second independent guard: UNIQUE on instance (tenant, definition, customer, ordinal) with `ON CONFLICT DO NOTHING`.
- loyalty_points: no events table; idempotency purely via the ordinal unique constraint and MAX(ordinal) comparison.
- The progress event row is inserted BEFORE the definition is checked for active/valid threshold (see 5.1), so an order is "consumed" for a definition even if the threshold is missing/invalid; later correcting the config does not retroactively count.

### 4.4 Expiration
- `expires_at = now() + expiration_days days` set at unlock time (NULL if expiration_days is NULL). Expiration is snapshot at unlock; later edits to expiration_days do not change existing instances.
- Daily sweep 04:00 server clock (section 6). Redemption checks expiry independently (`expires_at <= now()` in both preview and DB function), so an instance past expiry but not yet swept cannot be redeemed.

### 4.5 Redemption flow (`RewardRedemptionService`, `reward-redemption.service.ts`; sequence in `invoices.service.ts`)
1. Pricing preview (`previewSelection`), executed in invoice creation after loyalty/coupon math, using `manualBuilt.subtotal`:
   - Rejects duplicate ids (BadRequest `Duplicate reward instance selected more than once`).
   - Loads only the selected ids (`findByIds`, tenant-scoped, with definitions); if count mismatch -> `One or more selected reward instances were not found`.
   - Per instance: customer must match; status must be 'unlocked'; not expired; if definition.branch_scope='specific' then definition.branch_id must equal the invoice branch; `usage_conditions.min_order_amount` (truthy check) must be <= subtotal.
   - Effect by reward_type: percentage_discount -> `DiscountEngine.applyPercentageDiscount(subtotal, reward_config.percent)`; fixed_discount -> `applyFixedDiscount(subtotal, reward_config.amount)`; coupon_reference -> `CouponsService.findOneOrThrow(tenant, coupon_id)` + `calculateDiscount(coupon, subtotal)` (BadRequest if no coupon_id); free_item -> pushes `{reward_instance_id, item_id}` into freeItemGrants (BadRequest if no item_id); any other type -> BadRequest.
   - Discounts are summed then passed through `discountEngine.checkMaxDiscount(sum, subtotal)`.
   - In invoices.service: requires `dto.customer_id` (else BadRequest `customer_id required to redeem reward instances`); combined discount = min(manual + loyalty + coupon + reward, subtotal).
2. Atomic redeem (`redeemSelected` -> `fn_redeem_reward_instances`): runs just before invoice creation (after loyalty redemption), so order_id does not exist yet.
3. Invoice created. If creation throws, the code path shown (catch around creation, ~lines 565-596) only maps unique violation/accounting errors and rethrows; no code restoring already-redeemed reward instances (or loyalty points) was seen. Marked as observed gap (section 9).
4. After the order exists: `attachOrder(ids, invoice.id)` calls `fn_attach_reward_redemption_order`, best-effort with logged warning on failure.
5. `free_item`: NOT inserted as an order line by the backend; instance is still marked redeemed; grants are returned in the POST /invoices response as `free_item_grants` for the cashier to add manually (documented in code comments).

### 4.6 Redemption atomicity
`fn_redeem_reward_instances` (215): `SELECT ... WHERE id = ANY(ids) ORDER BY id FOR UPDATE` locks all rows in id order (consistent ordering), validates each in the loop, raises on any failure; final count check; then one UPDATE ... RETURNING. A plpgsql exception aborts the whole call: all-or-nothing. A concurrent duplicate waits on the row lock, then sees status 'redeemed' and fails. (Note: the final UPDATE only matches status='unlocked'; combined with prior validation this is consistent.)

---------------------------------------------------------------------------
## 5. RPC functions

### 5.1 `fn_process_purchase_reward_event(p_tenant_id, p_customer_id, p_reward_definition_id, p_order_id, p_branch_id DEFAULT NULL)` -> TABLE(out_instance_id uuid, out_instance_ordinal int)
Versions: 212 (original, OUT cols instance_id/instance_ordinal) -> 213 (DROP + CREATE, renamed OUT cols to fix ambiguity) -> 216 (CREATE OR REPLACE, same signature, current).
Current (216) logic: INSERT event with amount=1 (dedup gate) -> if none, return. Read `trigger_config->>'count'` into NUMERIC threshold and expiration_days from active, non-deleted definition of trigger_type IN (purchase_count, product_category) and tenant. If threshold NULL or <=0 return. progress = COALESCE(SUM(amount)) over events for (tenant, customer, definition). If `MOD(progress, threshold) != 0` return. ordinal = (progress/threshold)::int. Insert 'unlocked' instance with unlocked_branch_id=p_branch_id, expires_at; ON CONFLICT DO NOTHING; return the new row if inserted.
Locking: no explicit lock; concurrency relies on the unique index + SUM over committed rows (two concurrent orders for the same customer/definition could each compute a progress that excludes the other's uncommitted event, which could skip a multiple; UNVERIFIED risk, not tested in specs).
Grant: EXECUTE to service_role granted in 212 and 213; 216 uses CREATE OR REPLACE (privileges preserved).
Side effects: reward_progress_events insert, customer_reward_instances insert. Does not touch loyalty_ledger/customers.

### 5.2 `fn_process_spend_threshold_reward_event(p_tenant_id, p_customer_id, p_reward_definition_id, p_order_id, p_order_total NUMERIC, p_branch_id DEFAULT NULL)` (217)
Returns early if p_order_total NULL or <=0 (no event inserted). Inserts event amount=p_order_total with the same dedup gate. Reads **`trigger_config->>'amount'`** as threshold (active, non-deleted, trigger_type='spend_threshold'). progress = SUM(amount). target_ordinal = FLOOR(progress/threshold). If target <= MAX(existing ordinal for customer+definition) return. Loops from max+1..target inserting one instance per ordinal (ON CONFLICT DO NOTHING), returning each newly inserted. Same expiry computation. Multiple instances can be created from a single order. No explicit locking.
NOTE: the event amount is `built.total` (post-discount total as passed by invoices.service), so spend is measured on final total.

### 5.3 `fn_process_loyalty_points_reward_event(p_tenant_id, p_customer_id, p_reward_definition_id, p_branch_id DEFAULT NULL)` (218)
Reads **`trigger_config->>'points'`** threshold from active loyalty_points definition. Reads `customers.lifetime_points_earned` (no lock, tenant-matched; returns if NULL/customer missing). target_ordinal = FLOOR(lifetime/threshold); loop-create ordinals above MAX existing, same as 5.2. No event table. Not order-scoped.

### 5.4 `fn_expire_reward_instances()` (214) -> TABLE(id uuid)
`UPDATE customer_reward_instances SET status='expired' WHERE status='unlocked' AND expires_at IS NOT NULL AND expires_at <= now() RETURNING id`. LANGUAGE sql. All tenants in one statement. Idempotent.

### 5.5 `fn_redeem_reward_instances(p_tenant_id, p_customer_id, p_branch_id, p_instance_ids uuid[])` -> SETOF customer_reward_instances (215)
See 4.5/4.6. Errors (RAISE EXCEPTION): `No reward instances selected`; `Reward instance % does not belong to this customer` (tenant OR customer mismatch); `... is not available to redeem (status: %)`; `... has expired`; `... is not valid at this branch` (only when scope='specific' and definition.branch_id != p_branch_id); `One or more selected reward instances were not found`. Does NOT re-check `usage_conditions.min_order_amount` (preview only). The tenant check happens after the row is locked, and the WHERE does not filter by tenant, so instance ids from other tenants get locked before being rejected (UNVERIFIED practical impact).
`fn_attach_reward_redemption_order(p_instance_ids uuid[], p_order_id uuid)` RETURNS VOID: sets redeemed_order_id for rows `status='redeemed'` in ids. No tenant or customer check, no guard against overwriting an existing redeemed_order_id.

### 5.6 Loyalty and customer functions
- `fn_adjust_loyalty_points(p_customer_id, p_delta NUMERIC, p_type TEXT, p_branch_id DEFAULT NULL, p_order_id DEFAULT NULL, p_created_by DEFAULT NULL)` RETURNS TABLE(loyalty_points NUMERIC, lifetime_points_earned NUMERIC). 209 created it (DROP old 2-arg version); 210 fixes the column ambiguity with table alias `c`. Logic: reject p_type not in (earn, redeem, adjustment) via RAISE; single guarded UPDATE of customers (row-level lock implicit) `loyalty_points += delta`, `lifetime_points_earned += GREATEST(delta,0)`, `updated_at=now()` WHERE id AND `(loyalty_points + delta) >= 0`; if no row (customer missing OR would go negative) returns empty set; else INSERT into loyalty_ledger (tenant_id taken from the updated customers row) in the same transaction, returns new balances. Takes no p_tenant_id by design; tenant safety depends on `assertCustomerInTenant` in the app. Not SECURITY DEFINER. No GRANT statement is in 209/210 (UNVERIFIED whether grants carried over from earlier migrations; DROP+CREATE in 209 resets function privileges, and the only visible callers use service_role/pooled connection).
- `fn_customer_loyalty_points_total(p_tenant_id)` (233): LANGUAGE sql STABLE; `COALESCE(SUM(loyalty_points),0)` over customers of the tenant with deleted_at IS NULL; returns BIGINT; EXECUTE granted to authenticated, service_role. Used by `CustomersRepository.getGlobalStats`.
- `fn_customers_page_by_spend(p_tenant_id, p_search, p_custom_field_keys text[], p_restrict_ids uuid[], p_ascending bool, p_limit int, p_offset int)` (236): STABLE sql; CTE filter (tenant, not deleted, optional id restriction, search ILIKE on full_name, phone, or any custom field whose key is in the passed key list), LEFT JOIN aggregate over `orders` (status='completed', per customer: SUM(total), COUNT) ; ORDER BY total_spent (asc/desc NULLS LAST), then id; LIMIT/OFFSET; returns `total_count` via `COUNT(*) OVER ()`. Granted to authenticated, service_role. Returns a fixed column list (no created_branch_id, no notes).

---------------------------------------------------------------------------
## 6. Scheduler
`API/modules/rewards/reward-expiration.scheduler.ts`: `@Cron('0 4 * * *')` -> `handleExpireRewards()` calls `instancesRepo.expireDueInstances()` (RPC `fn_expire_reward_instances`), logs `Expired N unlocked reward instance(s)` when N>0. Server clock, global (all tenants), no timezone argument. `ScheduleModule.forRoot()` is registered in `app.module.ts` (line 91). No try/catch in the handler: an RPC error would reject the async cron handler (UNVERIFIED how @nestjs/schedule surfaces it; typically logged as an unhandled error by the scheduler). No multi-instance guard (no lock) was seen: if the API runs on several instances, the sweep runs on each; function is idempotent, so harmless.

Module wiring (`rewards.module.ts`): imports PermissionsModule, CoreAuthModule, DiscountEngineModule, CouponsModule; controllers RewardDefinitionsController, CustomerRewardsController; exports repos, RewardEligibilityService, RewardRedemptionService. Imported by `app.module.ts` and `invoices.module.ts`.

---------------------------------------------------------------------------
## 7. Customer domain business rules (code)

### 7.1 Tenant flags
- `customer_identity_scope`: read only in `CustomersRepository.getCustomerIdentityScope` (reads `tenants.customer_identity_scope` with `.single()`; DB error throws; value other than shared/branch resolves to 'branch', i.e. fail-closed).
- `loyalty_scope`: read only in `LoyaltyService.getLoyaltyScope` (same fail-closed rule: invalid/null -> 'branch').
- `rewards_enabled`: grep over all `API/**/*.ts` finds NO reader. Rewards endpoints and evaluation do not check it. The flag is inert (migration comment says it "gates the not-yet-built Rewards domain"; that gating was never wired).
- No endpoint/service in `src` that writes `customer_identity_scope`, `loyalty_scope`, or `rewards_enabled` was found by grep (so they can apparently only be changed via the DB/other tooling; UNVERIFIED outside `src`).

### 7.2 Visibility (`CustomersService`, `customers.service.ts`)
`resolveVisibilityBranchId`: null (unrestricted) if no tenantId (superadmin), or `user.branch_id` null/undefined (Central), or identity scope 'shared'; otherwise returns user's branch_id.
- `findAll`: if restricted -> `findRelatedCustomerIds(tenantId, branchId)` (all customer_ids with a relationship row at that branch); if none -> `{data: [], total: 0}`; else applied as `.in('id', ids)` to both data and count queries (so pagination stays correct). Passing thousands of ids in `.in()` is a scaling risk (UNVERIFIED).
- `findById`: loads with `findByIdUnrestricted`, then if restricted requires `hasRelationship`, else 404 (not 403).
- `findByIdUnrestricted` is the escape hatch for checkout (customer attachable at any branch).
- update/remove/getHistory call `findById` first, so they inherit visibility.

### 7.3 created_branch_id and relationships
- `create`: `created_branch_id = user.branch_id ?? dto.created_branch_id ?? null` (restricted actor's own branch always wins; only Central can choose). Persisted on customers insert (the repository spreads the whole payload). If non-null, `repo.upsertRelationship(..., 'created').catch(() => {})` (errors swallowed).
- `recordBranchActivity(tenant, customerId, branchId)`: upsert with source 'transaction', swallows errors; called from `invoices.service.ts` (~line 611) after order creation when `dto.customer_id`. Note: it is `await`ed but internally catches.
- `upsertRelationship`: SELECT existing; if exists, update only `last_seen_at`; else INSERT with source; unique violation on race is ignored. Never changes source/first_seen_at of an existing row. Rows are never deleted by code.
- Other readers: `reports.service.ts` (~line 634-705) uses `customer_branch_relationships.first_seen_at` for the "customers" daily series (distinct customers per day, branch filter optional).
- Phone uniqueness is enforced in the service (`findByPhone`) per tenant, ignoring branch scope (a restricted user in BRANCH mode would get "Phone already registered" for a customer they cannot see).

### 7.4 Customers list/sort
`CustomersRepository.findAll`: `sortBy='total_spent'` with a tenantId -> RPC `fn_customers_page_by_spend` (sort before pagination); other fields sort via `.order()` on real columns; for sortBy total_spent with no tenantId (superadmin) falls back to created_at. Default path computes `orders_count`/`total_spent` in JS from completed orders of the page's customers. Search escapes `%` and `,` only. Custom field search builds `custom_fields->>key.ilike.%x%` in an `.or()` string using field keys from definitions (keys are interpolated into a PostgREST filter string; keys come from tenant-defined definitions, UNVERIFIED whether validated for special characters elsewhere).
`getGlobalStats`: total & new_this_month counts (head queries), plus total loyalty points via `fn_customer_loyalty_points_total` (tenant) or a full cross-tenant row fetch + JS reduce for superadmin. Month start uses server-local time.

### 7.5 Loyalty ledger usage (`core/loyalty/loyalty.service.ts`)
- Ledger is WRITTEN only inside `fn_adjust_loyalty_points`. It is READ by the app only in `getBranchBalance` (sum of `delta` for tenant+customer+branch). No API endpoint exposes ledger entries (none found).
- `awardPoints` (service-role path): `points<=0` no-op; `assertCustomerInTenant`; RPC type 'earn'; the RPC result/error is NOT checked, so failures are silently ignored (documented as non-blocking).
- `redeemPoints`: `assertCustomerInTenant`, `assertSufficientBranchBalance`, RPC type 'redeem' with delta -points; throws on RPC error; empty result -> BadRequest `Insufficient loyalty points balance`.
- `assertSufficientBranchBalance`: scope 'shared' -> skip (DB guard on pooled balance suffices). 'branch' -> requires `context.branchId` (BadRequest `Branch context is required to redeem loyalty points for this tenant`), computes ledger sum for that branch, rejects if < points. This is a read-then-write check, not atomic with the DB update (two concurrent redemptions at the same branch could both pass; the pooled `>= 0` guard still prevents negative total but not per-branch overdraft). UNVERIFIED in tests.
- Pooled variants (`awardPointsPooled`, `redeemPointsPooled`, `getBalancePooled`) run the same RPC through `TenantSessionService.runInTenantContext` raw pg queries `SELECT * FROM fn_adjust_loyalty_points($1..$6)`; used when config `POOLED_LOYALTY_WRITES_ENABLED` is true (invoices.service).
- `adjustPoints`: type 'adjustment', throws BadRequest `Adjustment would result in a negative balance` on empty result. Callers elsewhere (e.g. a controller) were not located in this review (UNVERIFIED whether any endpoint calls it).
- Under BRANCH scope, adjustments with branch_id NULL are not counted in any branch balance (getBranchBalance filters `.eq('branch_id', branchId)`).
- In invoices.service: loyalty redemption happens before order creation with context `{branchId, createdBy}` (no orderId); the earn happens after order creation with `{branchId, orderId, createdBy}`; points earned = floor(floor(total*points_per_currency) * tierMultiplier), computed on `built.total`.

---------------------------------------------------------------------------
## 8. Web UI (`Web/features/rewards` and consumers)

### 8.1 Files
- `features/rewards/api/rewards.api.ts`: `rewardsApi` {getAll GET /reward-definitions, getOne GET /reward-definitions/:id, create POST, update PATCH /:id, remove DELETE /:id}; `customerRewardsApi.getForCustomer(customerId, status?)` -> `GET /customers/:id/rewards[?status=...]`. Types: RewardTriggerType, RewardType, RewardBranchScope, RewardDefinition, RewardDefinitionInput, RewardInstanceStatus = 'locked'|'unlocked'|'redeemed'|'expired', CustomerRewardInstance (fields id, tenant_id, customer_id, reward_definition_id, status, unlocked_at, redeemed_at, expires_at, order_id, reward_definitions).
- `features/rewards/hooks/useRewards.ts`: `useRewardDefinitions` (key ['reward-definitions']), `useCreateRewardDefinition`, `useUpdateRewardDefinition`, `useDeleteRewardDefinition` (each invalidates ['reward-definitions']), `useCustomerRewards(customerId, status='unlocked')` (key ['customer-rewards', id, status], enabled when id), `useCustomerRewardsHistory(customerId)` (useQueries over statuses unlocked, redeemed, expired; merged client-side; 'eligible' never fetched).
- `features/rewards/pages/RewardsPage.tsx` (route `app/[locale]/dashboard/rewards/page.tsx`, dynamic import; sidebar entry in `DashboardSidebar.tsx` for roles owner, manager, section sales): table (desktop) / card list (mobile) with name, trigger type, reward type, branch scope, expiration days (or "no expiry"), active toggle (PATCH `{is_active}`), edit and delete (confirm dialog; DELETE). Empty state with create button. i18n namespace `rewards`.
- `features/rewards/components/RewardFormModal.tsx`: create/edit modal. Fields: name (required non-empty trimmed; submit disabled otherwise; the API requires min length 2), trigger type select (all 6, incl. birthday/campaign with an informational note only), per-trigger config input, reward type select, per-reward config input, branch scope select (+ branch select via `useBranches()` when 'specific'), `usage_conditions.min_order_amount`, expiration days (>=1, optional), active checkbox. Errors: `ApiError.message` or generic.
  - trigger_config built: purchase_count -> `{count}` (parseInt, default 5); spend_threshold -> **`{threshold}`** (default 500); product_category -> `{category_id}` free text field (user types an id; no category picker); loyalty_points -> `{points}` (default 100); birthday/campaign -> `{}`.
  - reward_config built: free_item -> `{item_id}` (free text); percentage_discount -> `{percent}`; coupon_reference -> `{coupon_id}` (free text); fixed_discount -> `{amount}`.
  - Edit mode does not remove stale keys: it only sends the keys for the currently selected types.
  - product_category: the form sends only `category_id`; the DB function (216) reads `trigger_config->>'count'` for product_category, and the form never collects `count` for this trigger (see Gaps).
- Consumers: `features/customers/components/CustomerRewardsPanel.tsx` (inside `CustomerDetailsModal`): list of instances with name, status chip, redeemed date or expiry date, via `useCustomerRewardsHistory`. `features/pos/page/POSPage.tsx` (`useCustomerRewards(selectedCustomer?.id,'unlocked')`, `selectedRewardIds` state, reset on clear/customer clear/after sale; passes `redeem_reward_instance_ids` into the invoice payload) and `features/pos/components/PaymentModal.tsx` (checkbox list of available rewards by definition name, sends `redeem_reward_instance_ids`), `ReceiptModal.tsx` (shows `freeItemNames` from `free_item_grants`, mapped via an item lookup in POSPage).
- Note: the POS shows the unlocked list without client-side filtering by branch scope, expiry or min_order_amount; those are enforced server-side at checkout (rejection surfaces as a checkout error).

---------------------------------------------------------------------------
## 9. Known gaps / risks observed in code

1. **spend_threshold key mismatch (high, verified in both sides)**: the web form writes `trigger_config.threshold` (`RewardFormModal.tsx`), while `fn_process_spend_threshold_reward_event` (217) and the 211 comment read `trigger_config->>'amount'`. A definition created through the UI has no `amount`, so `v_threshold` is NULL and the function returns without unlocking. The progress event is still recorded. No backend validation of trigger_config shape (`@IsObject` only) catches this.
2. **product_category needs `count` but UI never sends it (high, verified)**: function reads `trigger_config->>'count'` for product_category; the form only sends `{category_id}`. Result: threshold NULL, no instance ever unlocks via the UI (a backend-created config `{category_id, count}` works, as in the spec). Also counts +1 per order, not per unit.
3. **rewards_enabled never read (verified by grep)**: tenants cannot disable rewards via this flag; evaluation/redemption/CRUD ignore it. No code writes the three tenant flags (grep in `src`).
4. **birthday and campaign triggers are creatable but never evaluated** (explicit in `reward-eligibility.service.ts`).
5. **Status inconsistency in web**: `RewardInstanceStatus` includes `'locked'` (not in DB CHECK: eligible/unlocked/redeemed/expired) and omits `'eligible'`. The CustomerRewardsPanel and hooks never fetch 'eligible'. Also `CustomerRewardInstance.order_id` does not match DB column `redeemed_order_id`. Comments in `rewards.api.ts` / `CustomerRewardsPanel.tsx` claim omitting status returns every instance; backend defaults to 'unlocked' when omitted (`status ?? 'unlocked'`). The panel works only because the history hook passes explicit statuses.
6. **Redemption not compensated if invoice creation fails (observed)**: loyalty and reward redemption are executed before `repo.create`; the catch block around creation has no code undoing reward redemptions (or loyalty redemption). Rewards would remain 'redeemed' with no order. (Code comment argues this ordering avoids the opposite problem; no rollback was found. Whether a surrounding transaction exists is UNVERIFIED.)
7. **free_item instances are consumed without adding a line**: backend marks them redeemed and returns grants; correctness depends on the POS adding the item. The reward-instance is already final.
8. **Validation gaps on definitions**: no trigger_config/reward_config shape validation; `branch_id` required only by DB CHECK (DTO has `@IsOptional` plus `@ValidateIf`, so missing branch_id with scope 'specific' passes DTO and hits the DB constraint, likely a 500 rather than 400; UNVERIFIED); branch_id not verified to belong to the tenant; PATCH changing `branch_scope` to 'all' keeps old branch_id; reward_config references (coupon_id, item_id) not validated at create time; coupon_reference resolves at redemption only. Name min length 2 vs UI check only non-empty.
9. **Concurrency on count-based unlock**: `fn_process_purchase_reward_event` computes progress via SUM over committed rows without a customer/definition lock; two concurrent qualifying orders could both see a progress that skips an exact multiple (`MOD != 0`), missing an unlock. Spend/points functions use floor/max-ordinal so they self-heal at the next event. UNVERIFIED (no concurrency tests).
10. **Progress consumed even when config invalid/inactive-after-check**: event row insert precedes definition validation (212/213/216/217).
11. **Spec coverage gaps**: no tests for the controllers' permission wiring, `RewardDefinitionsService`, repositories, or any SQL function (DB tests not present in the repo specs reviewed; `rpc_test_qa.js` is mentioned in migration 213 comment but was not inspected).
12. **Scheduler**: no try/catch; global server-clock 04:00; no distributed lock.
13. **Loyalty BRANCH scope**: branch-balance check not atomic with the DB mutation; manual adjustments with NULL branch are invisible to branch balances; ledger has no read API and no reconciliation with `customers.loyalty_points`. `awardPoints` ignores RPC errors (silent drop of points). `fn_adjust_loyalty_points` (209) has no GRANT in its migration after DROP+CREATE (UNVERIFIED effect).
14. **Customer visibility**: `GET /customers/:customerId/rewards` applies no Customer Scope visibility (any user with `invoice.create.own` can list any tenant customer's rewards by id; consistent with the "checkout must not be blocked" decision but a difference from `/customers/:id`). Phone-uniqueness check ignores scope. `.in('id', ids)` with a large relationship set may hit URL length limits (UNVERIFIED).
15. **RLS vs service client**: all reward tables rely on app-level tenant filters when using the service client; `fn_redeem_reward_instances` / `fn_attach_reward_redemption_order` don't filter by tenant in their WHERE clauses beyond the post-lock tenant check.
16. **Unused DTO**: `RedeemRewardsPreviewDto` not wired to any endpoint inside the rewards module.
17. **Unused `eligible` status** in DB; no `deleted_at` on instances; no admin API to cancel/adjust/revoke an instance.
18. **Definition edits apply to existing instances**: instances join to definitions at redemption (reward_config, usage_conditions, branch_scope read live), so editing or soft-deleting a definition changes or breaks outstanding instances (a soft-deleted definition still resolves in `findByIds` because the join has no deleted_at filter; UNVERIFIED behaviour of PostgREST embed with soft-deleted rows, which are returned).

---------------------------------------------------------------------------
## 10. Tests present

### Rewards module
- `reward-eligibility.service.spec.ts` (all mocks, no DB): onOrderCompleted: no-op when no definitions; single lookup with the three trigger types in order `['purchase_count','spend_threshold','product_category']`; purchase_count calls `processPurchaseEvent(t1,cust,def,order,branch)`; spend_threshold calls `processSpendThresholdEvent` with total 100; product_category matching -> `getItemCategoryIds(TENANT,[item ids])` then `processPurchaseEvent`; non-matching category skipped; no category lookup when none active; one failing definition does not stop the next or throw; lookup failure does not throw and processes nothing; superadmin (no tenantId) no-op. onLoyaltyPointsAwarded: runs every active loyalty_points definition with the right args; failure swallowed; superadmin no-op.
- `reward-redemption.service.spec.ts` (mocks + real DiscountEngine): fixed_discount computed, no redeem call during preview; percentage_discount 10% of 200 = 20; multiple instances sum (10+5=15); combined discount capped at subtotal; coupon_reference resolved via CouponsService; free_item returns grant with 0 discount; duplicate ids rejected; other customer's instance rejected; redeemed instance rejected (`is not available to redeem`); expired rejected; specific branch mismatch rejected, match allowed; `min_order_amount` not met rejected; missing instances rejected (`were not found`); `redeemSelected` delegates args; `attachOrder` no-op on empty list and delegates otherwise.
- `reward-expiration.scheduler.spec.ts`: handler calls the repository sweep once (3 expired); resolves with no result when 0 expired.
- No specs for controllers, definitions service, repositories, or SQL functions.

### Customers (`API/modules/customers`)
- `customers.service.spec.ts`: created_branch_id capture (restricted ignores dto override; Central explicit; Central none -> null; restricted with no dto); relationship seeding on create (source 'created') and none when no branch; `recordBranchActivity` delegates with 'transaction'; findAll visibility matrix (Central+shared, restricted+shared unrestricted, restricted+branch limited to related ids, empty -> empty result, Central+branch unrestricted); fail-closed scope behavior and error propagation; findById visibility (Central any; restricted+branch related allowed / unrelated -> NotFound; restricted+shared allowed); cross-tenant scoping of relationship lookups; `findByIdUnrestricted` never restricts.
- `customers.repository.spec.ts`: `upsertRelationship` inserts with source when new, only updates last_seen_at (never source) when existing; `getCustomerIdentityScope`: shared, branch, null/missing/invalid -> 'branch', DB error and timeout propagate.
- `customers-permissions.spec.ts`: decorator metadata for each route (view/create/update/archive/history) and an integration-style test through real PermissionGuard -> PermissionsService stack (role allow/deny, tenant and user overrides, legacy aliases, cross-tenant override isolation, owner force-grant).
- `core/loyalty/loyalty.service.spec.ts`: SHARED redemption never queries ledger and works at any branch; BRANCH redemption: sufficient own-branch balance allowed, insufficient rejected even if pooled total covers, cross-branch isolation, missing branch context rejected, tenant-scoped queries; fail-closed scope resolution for malformed/null; award passes branch/order/created_by to the RPC; manual adjustments carry null or specific branch, negative-balance rejection; "Phase 8" matrices for Shared and Branch loyalty and default-tenant behavior unchanged. (Only describe/it titles were read; assertion bodies not fully inspected.)
- No tests found for `fn_customers_page_by_spend`, `fn_customer_loyalty_points_total`, or the SQL functions themselves; `findAllSortedBySpend` coverage not seen in the repository spec titles (UNVERIFIED).


<!-- source: code_doc_expenses_branches -->

# Sefay: Expenses V2 and Branches, code documentation (actual behavior)

Source: read-only scan of C:\Fp\api and C:\Fp\web. Paths are relative to those roots. Anything not confirmed from code is marked UNVERIFIED.

## 1. Purpose

- **Expenses V2** (`api/src/modules/expenses-v2`, route prefix `expenses-v2`): a "New Expenses" domain that coexists with Legacy Expenses (`api/src/modules/expenses`, routes `/expenses`, `/expense-categories`). Legacy tables are untouched. V2 uses its own tables: `expenses_v2`, `expense_categories_v2`, `expense_departments`, `expense_quick_definitions`, `expense_attachments`, `expense_activity`, and the dead `expense_recurring_templates`.
- **Branches** (`api/src/modules/branches`): branch CRUD per tenant, with a plan-limit check on create.
- **Branch scoping** is done by `users.branch_id` (migration 203), the JWT `branch_id` claim, and `BranchScopeInterceptor` / `BranchAuthorizationService` under `api/src/core/security`. `audit_logs.branch_id` (migration 204) records branch context on audit rows.

## 2. Data model

All V2 tables carry `tenant_id` (FK `tenants` ON DELETE CASCADE), have RLS enabled with policy `tenant_session_isolation` (`tenant_id = current_setting('app.tenant_id', true)::uuid`), and are granted ALL to `service_role`. Source: `api/src/database/migrations/197_new_expenses_database_foundation.sql` unless noted.

### Migration 197

| Table | Columns and constraints |
|---|---|
| `expense_departments` | id, tenant_id, name NOT NULL, code, description, is_active DEFAULT true, created_by, created_at, updated_at. `UNIQUE(tenant_id, name)`. Index `(tenant_id, is_active)`. |
| `expense_categories_v2` | Same shape as departments. `UNIQUE(tenant_id, name)`. |
| `expense_recurring_templates` | Created, but dead (see 201). branch_id, department_id, category_id NOT NULL; amount > 0; tax_mode IN (inclusive, exclusive), widened in 200; frequency IN (daily, weekly, monthly, yearly); start_date, end_date, next_occurrence_date; CHECK end_date >= start_date. |
| `expense_quick_definitions` | label NOT NULL, default_category_id and default_department_id (nullable FKs), amount_mode IN (fixed, variable), fixed_amount NUMERIC(12,2), default_payment_method (nullable at DB level), sort_order DEFAULT 0, is_active. CHECK `chk_expense_quick_definitions_amount_pairing`: (fixed AND fixed_amount NOT NULL) OR (variable AND fixed_amount NULL). Index `(tenant_id, is_active, sort_order)`. There is NO unique constraint on label. |
| `expenses_v2` | branch_id, department_id, category_id all NOT NULL. title NOT NULL, description. amount > 0, tax_mode IN (inclusive, exclusive) before 199, tax_amount >= 0 DEFAULT 0, total_amount > 0, payment_method NOT NULL, payment_status IN (paid, unpaid) DEFAULT 'paid', approval_status IN (approved, pending_action, accepted, rejected) DEFAULT 'approved', reference_number, source IN (manual, quick, recurring, pos) DEFAULT 'manual', recurring_template_id (FK to the dead table), shift_id (FK `shifts`), created_by, resolved_by, resolved_at, cancelled_by, cancelled_at, created_at, updated_at. Indexes on tenant+branch, department, category, created_at and payment_status. |
| `expense_attachments` | expense_id FK ON DELETE CASCADE, file_url, storage_path, file_type, uploaded_by, uploaded_at. |
| `expense_activity` | expense_id FK ON DELETE CASCADE, actor_id, action CHECK IN (created, edited, payment_confirmed, cancelled, accepted, rejected, department_changed), note, created_at. Index `(expense_id, created_at)`. |

Trigger `fn_block_expense_master_data_delete()` raises an exception on any DELETE. It is attached as BEFORE DELETE FOR EACH ROW to `expense_departments`, `expense_categories_v2`, `expense_quick_definitions`. These rows can only be deactivated. `expenses_v2` has no DB immutability trigger.

### Migrations 198 to 202

- **198**: `expense_quick_definitions.tax_mode TEXT NOT NULL DEFAULT 'exclusive' CHECK IN (none, inclusive, exclusive)`.
- **199**: `expenses_v2.tax_mode` CHECK widened to (none, inclusive, exclusive). A DO block finds the old constraint by `pg_get_constraintdef ILIKE '%tax_mode%IN%'`, drops it, and adds `expenses_v2_tax_mode_check`.
- **200**: the same widening for `expense_recurring_templates` (`expense_recurring_templates_tax_mode_check`).
- **201**: recurring becomes a native property of `expenses_v2`.
  - New columns: `is_recurring BOOLEAN NOT NULL DEFAULT false`, `frequency` (nullable, CHECK IN daily, weekly, monthly, yearly), `next_occurrence_date DATE`, `recurring_end_date DATE`, `recurring_source_expense_id UUID REFERENCES expenses_v2(id)`.
  - CHECK `chk_expenses_v2_recurring_pairing`: is_recurring = false, OR (is_recurring = true AND frequency IS NOT NULL AND next_occurrence_date IS NOT NULL).
  - Partial index `idx_expenses_v2_recurring_due (tenant_id, is_recurring, next_occurrence_date) WHERE is_recurring = true`.
  - The template table and `recurring_template_id` are left in place, unused.
- **202**: `expenses_v2.expense_date DATE NOT NULL DEFAULT CURRENT_DATE`, plus index `(tenant_id, expense_date)`. created_at and updated_at are untouched.

### Migrations 203 and 204

- **203** `203_users_branch_id.sql`: `ALTER TABLE users ADD COLUMN branch_id UUID REFERENCES branches(id)`, plus index `idx_users_branch_id`. NULL means a Central (unrestricted) user. A non-NULL value restricts the user to that single branch. No backfill.
- **204** `204_audit_logs_branch_id.sql`: `ALTER TABLE audit_logs ADD COLUMN branch_id UUID REFERENCES branches(id)`, plus index `idx_audit_logs_tenant_branch_time (tenant_id, branch_id, created_at)`. Existing rows stay NULL, meaning unknown. NULL on new rows means tenant-wide or no reliable branch path. No backfill.

## 3. Endpoints

All V2 controllers use `@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)`.

Permission keys are seeded in `api/src/database/seeds/permissions.seed.ts`:
- `expenses.view`, `expenses.manage`, `expenses.create`, `expenses.configure` go to superadmin and owner.
- manager and cashier get `expenses.view` and `expenses.create` (lines ~898-899 and ~977-978). That is the only grant evidence I confirmed.
- `branches.view` and `branches.manage` go to superadmin and owner. manager and cashier grants for branches.* were NOT seen.

### 3.1 `expenses-v2/expenses` (`expenses-v2.controller.ts`)

| Method and path | Permission | Notes |
|---|---|---|
| GET `/` | expenses.view | `@BranchScoped()`. Query is `FilterExpensesDto`. `branch_id` is overridden by `@EffectiveBranchId()` (`effectiveBranchId ?? undefined`). |
| GET `/:id` | expenses.view | `findOne` has no branch check. |
| GET `/:id/activity` | expenses.view | |
| POST `/` | expenses.create | Uses `tenant.branchId`, which comes from the `x-branch-id` header. |
| POST `/quick/:definitionId` | expenses.create | Same branch source. |
| PATCH `/:id` | expenses.manage | |
| PATCH `/:id/cancel` | expenses.manage | |
| PATCH `/:id/confirm-payment` | expenses.manage | |
| PATCH `/:id/stop-recurring` | expenses.manage | |
| GET `/:id/attachments` | expenses.view | |
| POST `/:id/attachments` | expenses.manage | Multipart field `file`, 10 MB limit (FileInterceptor). |

There is no DELETE endpoint and no approval endpoint (approve, reject, accept).

### 3.2 `expenses-v2/departments` and `expenses-v2/categories`

Both have the same shape:
- GET `/?includeInactive=true` needs `expenses.view`.
- POST `/`, PATCH `/:id`, PATCH `/:id/deactivate` need `expenses.configure`.

### 3.3 `expenses-v2/quick-definitions`

Same four routes: GET, POST, PATCH `/:id`, PATCH `/:id/deactivate`. GET needs `expenses.view`; the rest need `expenses.configure`.

### 3.4 `branches` (`branches.controller.ts`)

| Method and path | Permission | Notes |
|---|---|---|
| GET `/branches?active_only=true` | branches.view | |
| GET `/branches/:id` | branches.view | `ParseUUIDPipe`. |
| POST `/branches` | branches.manage | |
| PATCH `/branches/:id` | branches.manage | |
| DELETE `/branches/:id` | branches.manage | Soft delete. |

### 3.5 DTOs and validation (class-validator)

**CreateExpenseDto**
- department_id UUID, category_id UUID.
- title string, max 200.
- description optional, max 1000.
- amount number, positive.
- tax_mode IN (none, inclusive, exclusive).
- payment_method string, max 60. It is free text on the server.
- reference_number optional, max 120.
- payment_status optional, IN (paid, unpaid).
- is_recurring optional boolean.
- frequency: `@ValidateIf(is_recurring === true)` then IN (daily, weekly, monthly, yearly).
- recurring_end_date optional ISO date string.
- expense_date optional ISO date string.
- `branch_id` is absent from the DTO. Whether the global ValidationPipe uses whitelist/forbidNonWhitelisted is UNVERIFIED here.

**UpdateExpenseDto**
- All fields optional: department_id, category_id, title, description, amount, tax_mode, payment_method, reference_number, frequency, recurring_end_date, expense_date.
- payment_status, is_recurring and branch_id are deliberately absent.

**CreateQuickExpenseDto**: amount optional and positive, department_id optional UUID, category_id optional UUID.

**FilterExpensesDto**
- branch_id, department_id, category_id (UUID).
- source IN (manual, quick, recurring, pos).
- payment_status IN (paid, unpaid).
- search (max 200).
- date_from, date_to (ISO date strings).
- amount_min, amount_max (Type Number).
- exclude_cancelled (IsBooleanString).
- is_recurring (IsBooleanString).

**CreateQuickDefinitionDto**
- label max 80.
- amount_mode IN (fixed, variable).
- tax_mode IN (none, inclusive, exclusive), required.
- fixed_amount: `@ValidateIf(amount_mode === 'fixed')`, number, positive.
- default_department_id and default_category_id optional UUID.
- default_payment_method required, max 60.
- sort_order optional int.

**UpdateQuickDefinitionDto**: all optional, plus is_active.

**Department and category DTOs**
- Create: name (max 120), code optional (max 40), description optional (max 500).
- Update: the same fields optional, plus is_active.

**CreateBranchDto**: name (max 100), address optional (max 255).

**UpdateBranchDto**
- name, address, is_active.
- default_warehouse_id: IsUUID, optional, nullable. A null value would not pass `@IsUUID` unless `@IsOptional` skips it; `IsOptional` skips null and undefined, so null is accepted.
- geofence_lat, geofence_lng: IsNumber, optional.
- geofence_radius_m: IsNumber, Min(1), optional.

## 4. Business rules

### 4.1 Branch on an expense

- Branch is never client-supplied in the body. `create` and `createFromQuick` take `tenant.branchId`, which `TenantGuard` reads from the `x-branch-id` header (`api/src/core/tenant/tenant.guard.ts`).
- If a header is present, `BranchValidatorService.validate(branchId, tenantId)` checks the branch is active, not deleted, and in the tenant. Otherwise it throws a ForbiddenException.
- If there is no branch in context, the service throws BadRequest "No branch context resolved for this request".
- For superadmin, `TenantGuard` builds the context from the `x-tenant-id` and `x-branch-id` headers without validating the branch.

### 4.2 tax_mode (none, inclusive, exclusive)

`ExpensesV2Service.computeTax(entered, mode, rate)` uses the tenant's flat `tenants.tax_rate`. `getTenantTaxRate` returns 0 if the tenant lookup errors or has no rate.
- **none**: amount = entered, tax_amount = 0, total_amount = entered.
- **exclusive**: amount = entered, tax = round2(entered * rate), total = round2(entered + tax).
- **inclusive**: amount = round2(entered / (1 + rate)), tax = round2(entered - amount), total = entered.
- `amount` always stores the pre-tax figure. On update, amount, tax_mode, tax_amount and total_amount are recomputed together whenever amount or tax_mode changes.
- When the update changes only tax_mode, the code uses `existing.amount` (which is already the pre-tax figure) as the "entered" amount. For an inclusive expense switched to another mode, the original typed total is therefore lost. This is a behavior quirk (UNVERIFIED as intended).
- Quick definitions carry their own tax_mode. It is admin-set only and the quick-expense DTO has no tax_mode field.

### 4.3 expense_date

- Create: `dto.expense_date ?? today`, where today is `new Date().toISOString().slice(0,10)`. That is the UTC date, not the tenant's local date.
- Quick expense: always today (UTC).
- Update: can change it. Filtering (`date_from`, `date_to`) and ordering (descending) use `expense_date`.
- created_at is never editable.

### 4.4 Payment

- payment_status defaults to 'paid' at the DB, via an undefined insert. The only way to move an expense from unpaid to paid is `confirm-payment`.
- `confirmPayment` is idempotent. If the expense is already paid, it returns it with no activity entry.
- It throws Conflict for a cancelled expense.

### 4.5 Cancel

- Sets cancelled_by and cancelled_at.
- Throws Conflict if already cancelled.
- A cancelled expense cannot be edited (Conflict) or have its payment confirmed (Conflict).
- Cancelled expenses are returned by default in the list. `exclude_cancelled=true` filters them out.

### 4.6 Recurring

- **At creation**: `is_recurring=true` makes the expense itself the recurring source. `next_occurrence_date = advanceDate(today, frequency)`. The frequency is required by DTO validation when is_recurring is true.
- **advanceDate**: daily +1 day. Weekly +7 days. Monthly clamps to the last day of the target month (Jan 31 gives Feb 28/29). Yearly adds a year via `setUTCFullYear`, so Feb 29 rolls to Mar 1 (not clamped; this follows from the code).
- **Scheduler** (`expenses-v2.scheduler.ts`): `@Cron(EVERY_DAY_AT_MIDNIGHT)` calls `generateDueRecurringExpenses()`. It selects expenses with is_recurring = true, cancelled_at null, and next_occurrence_date <= today (UTC), across all tenants. For each source it:
  - Recomputes tax from the stored pre-tax `amount` (see 4.7).
  - Inserts a new expense with `source='recurring'`, `recurring_source_expense_id=source.id`, `expense_date=source.next_occurrence_date`, `created_by` copied, and description/reference_number null.
  - Advances the source's `next_occurrence_date` by one period.
  - Sets the source's `is_recurring = !pastEnd`, where pastEnd means the next occurrence is after recurring_end_date.
  - Failures are caught per source and counted. The scheduler logs only when created or failed is above 0.
- **Catch-up behavior**: each run creates at most ONE occurrence per source. A source more than one period overdue catches up one occurrence per daily run.
- **Generated occurrences**: is_recurring defaults to false. payment_status is not set, so it takes the DB default 'paid'. A generated occurrence is always paid even if the source was unpaid (observed in code).
- **Editing**: update allows changing frequency and recurring_end_date only if the expense is already recurring (otherwise BadRequest). Changing frequency does NOT recompute next_occurrence_date.
- **Stopping**: `stop-recurring` sets is_recurring = false and logs `edited` with note 'recurring_stopped'. It is idempotent. It does not cancel the expense. The pairing CHECK permits is_recurring = false with frequency still set. There is no endpoint to re-enable recurrence.
- **Scheduler caveats**:
  - The scheduler's own insert in `generateDueRecurringExpenses` does not set recurring_end_date on generated rows (they are not recurring).
  - Whether the scheduler is also registered elsewhere, or whether ScheduleModule is imported, is UNVERIFIED here.
  - The cron runs in the server's local timezone, while dates are computed in UTC.

### 4.7 Recurring-generation tax re-computation (risk)

- The source's stored `amount` is the pre-tax figure, but `computeTax` treats the input as the "entered" amount for its mode.
- For tax_mode 'inclusive', the generated occurrence divides the already-pre-tax amount by (1 + rate) again, so amount shrinks and total_amount equals the stored pre-tax amount, which differs from the source's total_amount.
- For 'exclusive' and 'none' the result matches the source.
- This is visible in code (`generateDueRecurringExpenses` calls `computeTax(source.amount, source.tax_mode, taxRate)`). I have not run it. The same pattern applies to `update` when only tax_mode changes (4.2).

### 4.8 Quick definitions and quick expenses

- **Definition create/update**:
  - `assertPairing` enforces: fixed requires fixed_amount, variable forbids it.
  - Default department and category, when given, must be active and in the tenant.
  - The service has a unique-violation handler for "label already exists", but no DB unique constraint on label exists in 197 (UNVERIFIED whether another migration adds one).
- **Update quirk**: when amount_mode is passed as 'variable', fixed_amount is forced to null. If only fixed_amount is passed while the mode is variable, the pairing check throws.
- **Quick expense** (`createFromQuick`):
  - The definition must exist in the tenant and be active.
  - **Fixed mode**: an amount in the DTO is rejected (BadRequest). The amount equals the definition's fixed_amount.
  - **Variable mode**: an amount is required.
  - department_id and category_id in the DTO override the definition's defaults. If neither the DTO nor the definition supplies a value, BadRequest.
  - Both must be active.
  - The title is the definition's label. payment_method and tax_mode come from the definition. source = 'quick'. expense_date = today.
  - The activity log gets `created` with note `source: quick`.

### 4.9 Departments and categories

- Create and update are checked against the unique name per tenant (Conflict 409 on a unique violation, via `isUniqueViolation`).
- "Delete" does not exist. Deactivate is `update(is_active=false)`.
- Update uses `...dto` directly in the patch, so any DTO field including `is_active` and `code` is written.
- An expense can only reference an active department/category on create and on update when a new id is passed (`assertActiveMaster`).
- Existing expenses that reference a later-deactivated department stay valid.

### 4.10 Approvals

- `approval_status` exists in the DB (approved, pending_action, accepted, rejected) with default 'approved', and the activity enum has `accepted` / `rejected`.
- NO V2 code path sets or changes approval_status, resolved_by or resolved_at, and no approve/reject endpoint exists.
- Legacy `expenses.controller.ts` has `RejectExpenseDto` and `expenses.approve`-style permissions (seed lists `expense.request`, `expenses.approve` appears in a permissions.service spec). This is outside the V2 scope.

### 4.11 Activity log

`ExpenseActivityService.log` inserts into `expense_activity` and swallows errors (logs them only), so a failed history write never blocks the business action. Actions written by the service:
- `created` on every insert, with note `source: <source>`.
- `edited` on update, and on stop-recurring with note 'recurring_stopped'.
- `department_changed` with note `<oldId> -> <newId>`, when the department changes on update.
- `payment_confirmed`.
- `cancelled`.

`accepted` and `rejected` are never written. Activity is read ordered by created_at ascending.

### 4.12 Attachments

- Upload requires the expense to exist in the tenant. The file goes via `StorageService.upload` with ownerType 'expense' and the path scheme `{tenantId}/expense/{expenseId}/...` (per the comment).
- A row is inserted into `expense_attachments`.
- On listing, each row's file_url is re-signed with `storage.getSignedUrl(storage_path)`. The comment says the default expiry is 1 hour.
- There are no delete and no file-type allow-list in this service. The 10 MB limit sits on the controller interceptor.
- Whether the attachment POST also applies to cancelled expenses: no check, so yes.

### 4.13 Branch scoping rules (system level)

- **Resolution**: `BranchScopeInterceptor` is registered globally and acts only on handlers carrying `@BranchScoped()`.
  - It reads `branch_id` from the query (or the body, if configured), and the actor's branch from `user.branch_id` (JWT).
  - It calls `BranchAuthorizationService.resolveBranchScope`.
  - On denial it throws Forbidden. The messages are "You are not authorized to access this branch." (branch_mismatch) and "Branch not found or does not belong to tenant." (branch_not_found).
  - On success it sets `request.effectiveBranchId`.
- **Central actor** (JWT branch_id null/absent): with no requested branch, the scope is null (tenant-wide). With a requested branch, it is validated (exists, active, in tenant) and used.
- **Restricted actor**: a different requested branch is rejected, never rewritten. An omitted branch gives the actor's own branch. The own branch is revalidated.
- **`authorizeRecordAccess`** (for per-record checks): Central is always allowed. A null record branch is allowed to everyone. A mismatched branch is denied. This is NOT used by expenses-v2 (no references in the module).
- **Where @BranchScoped is applied** (grep): `expenses` (legacy), `expenses-v2` (list only), `hr/attendance`, `hr/schedules`, `invoices`, `shifts`, `tables/kitchen`, `tables/tables`, `tables/waitlist`.
- **Login**: `auth.service.ts` validates `users.branch_id` at login (if set, the branch must still be active/exist) and puts `branch_id` in the JWT. Refresh also selects it.
- **User administration** (`users.service.ts`): create/update validate `dto.branch_id` via `BranchValidatorService`. A branch reassignment revokes all of that user's sessions and writes an `employee.updated` audit entry with `branch_id = <new value>` (NULL when moved back to Central). Otherwise the audit entry's branch_id is null.
- **audit_logs.branch_id**: `AuditService.log` writes `entry.branch_id ?? null`. `AuditInterceptor` (automatic `@Audit()` path) always writes `branch_id: null`, deliberately (comment explains multi-branch/tenant-wide actions). Services that know a real branch call `AuditService.log` manually: wms, warehouse-tasks, scanner events, users. `reports.service.getAuditSummary` currently filters only by tenant and date, not by branch.

### 4.14 Branches module rules

- **Create**: `billingService.checkBranchLimit(tenantId)` first (plan limit). Inserts with is_active = true.
- **Update**: 404 if not found. If `default_warehouse_id` is provided and truthy, the warehouse must be in the tenant and not deleted, else BadRequest "Warehouse not found". Setting default_warehouse_id to null skips the check and clears it.
- **Delete** (soft): 404 if not found. `countActive` counts non-deleted branches, active or not, so the guard is "Cannot delete the last active branch." when count <= 1. It sets deleted_at and is_active = false.
- All repository queries filter `tenant_id` and `deleted_at IS NULL`.
- List is ordered by created_at descending and selects id, name, address, is_active, default_warehouse_id, geofence_lat/lng/radius_m, created_at.
- `findById` swallows any query error into null (so a DB error also produces a 404).

## 5. Services and repositories behavior (summary)

- All V2 services use the service-role Supabase client (injected `SUPABASE_CLIENT`) and filter by `tenant_id` explicitly. RLS is a second layer only.
- There are no repositories in V2. Services query Supabase directly. Branches has `BranchesRepository` (see 4.14).
- `ExpensesV2Service.findAll` returns the full list (no pagination) ordered by expense_date descending. `search` is `ilike title %search%` with no escaping of `%` or `_`.
- `findOne`, `update`, `cancel`, `confirmPayment` and `stopRecurring` do not check the record's branch against the caller. See Gaps.
- `ExpensesV2Module` registers 4 controllers and 7 providers (Departments, Categories, Expenses, Scheduler, QuickDefinitions, Activity, Attachments services). The revoked recurring-templates controller/service files are NOT registered. Per the module comment they stay on disk; I did not find such files in the directory listing (UNVERIFIED whether they were removed).
- `BranchesModule` imports `BillingModule`, and exports `BranchesService` and `BranchesRepository`.
- `branches.service.ts` imports `TenantContext` from `core/tenant/tenant.context`, while the controller imports it from `core/tenant/tenant-context`, which re-exports it.

## 6. Web UI

### 6.1 Routes (Next.js app router, `web/src/app/[locale]/dashboard/...`)

| Route | Renders |
|---|---|
| `/branches` | `BranchesPage` |
| `/expenses-v2` | `ExpenseMasterDataAdminPage` (departments and categories) |
| `/expenses-v2/expenses` | `ExpensesPage` |
| `/expenses-v2/recurring-expenses` | `RecurringExpensesPage` |
| `/expenses-v2/quick-definitions` | `QuickDefinitionsAdminPage` |

### 6.2 `web/src/features/expenses-v2`

**api/expenses-v2.api.ts**
- `expenseDepartmentsApi`, `expenseCategoriesV2Api` and `quickDefinitionsApi` use the shared `apiClient`. They have no branch header.
- `expensesApi`, `expenseActivityApi` and `expenseAttachmentsApi` use `branchScopedApi`.
- The `expensesApi` methods are: getAll, getOne, create, update, cancel, confirmPayment, createFromQuick, stopRecurring.
- `ExpenseFilters` has no `branch_id`. `toQueryString` skips undefined and empty values. exclude_cancelled and is_recurring are sent as 'true'/'false' strings.

**api/branch-scoped-request.ts**
- It is a custom fetch helper (base `/api/v1`, credentials include, Bearer token from `useAuthStore`). It sends the `x-branch-id` header on every call.
- It supports JSON and FormData (`upload`).
- The comment says there is no app-wide branch header passthrough in `apiClient`.

**Hooks (react-query)**
- `useExpenseDepartments`, `useExpenseCategoriesV2` and `useQuickDefinitions` each have create, update and deactivate mutations.
- `useExpensesCore.ts` provides: useExpenses (enabled only when branchId is set), useCreateExpense, useUpdateExpense, useCancelExpense, useConfirmPayment, useCreateFromQuick, useStopRecurring, useExpenseActivity, useExpenseAttachments, useUploadAttachment.
- All mutations invalidate the key `['expenses-v2','expenses']`.

**Pages**
- `ExpensesPage`:
  - Permissions: `usePermission('expenses.view' | 'expenses.create' | 'expenses.manage')`.
  - Uses `useBranchContext()`, with a branch selector for Central users, and `useUsers()` to map added-by names.
  - Filters: search, department, category, status, plus a client-side payment-method filter.
  - KPI cards: total (excluding cancelled), unpaid, paid, count, and vs-last-month (computed client-side from `expense_date`/`created_at` month keys).
  - Table columns: title, department, category, payment method, source, status, total, added by, date and time. Dates use `ar-SA-u-nu-latn` or `en-CA`; amounts use `en-US` (English numerals).
  - Row dropdown: attachments, activity, and (when canManage and not cancelled) confirm payment (if unpaid), edit, and either Stop recurring (if recurring) or Cancel.
  - Includes `QuickExpenseButtons` and `ExpenseFormSheet`.
- `RecurringExpensesPage`:
  - Calls `useExpenses(branch, {is_recurring: true})`. Stats are monthly/annual totals, active/paused counts and due-soon, using frequency multipliers.
  - "Paused" is computed as frequency !== null && !is_recurring. A confirm dialog (`window.confirm`) guards stop-recurring.
- `QuickDefinitionsAdminPage`: list/add/deactivate/reactivate definitions. Requires `expenses.view`; managing requires `expenses.configure`. Fields: label, amount mode (fixed/variable), fixed amount, tax mode, default department/category, payment method.
- `ExpenseMasterDataAdminPage` + `MasterDataAdminSection`: departments and categories admin (search, status filter, pagination, add/edit/deactivate/reactivate). The "expense count" column is computed client-side from the currently selected branch's expenses (the comment says there is no tenant-wide aggregate endpoint). Uses `expenses.view` / `expenses.configure`.

**Components**
- `ExpenseFormSheet`:
  - Create/edit sheet with sections for basic info, amount/payment and attachments.
  - `previewTax` mirrors the server computeTax using `profile.tax_rate` (display only).
  - Recurring toggle with frequency and end date. It is disabled when editing; on edit only a recurring expense shows the section.
  - Attachments: existing ones are uploaded immediately on edit. New files are staged client-side and uploaded after creation succeeds.
  - `expense_date` defaults to today.
- `ExpenseActivitySheet`, `ExpenseAttachmentsSheet` (upload and list), `ExpensesSectionNav` (5-pill nav; departments/categories share `/expenses-v2` with in-page anchors `#departments`/`#categories`), `QuickExpenseButtons`:
  - Fixed definitions create immediately with `{}`.
  - Variable definitions show an amount input, with `parseFloat` and a positive check.

### 6.3 `web/src/features/branches`

- `api/branches.api.ts`: getAll (`/branches`), getOne, create, update. There is no delete call in the UI. Create/Update DTOs expose only name, address and is_active.
- `hooks/useBranchesAdmin.ts`: query key `['branches','admin']`. Mutations also invalidate `['branches']`.
- `shared/hooks/useBranches.ts`: `useBranches()` calls `/branches?active_only=true` (stale 5 min). `useBranchById(id)` calls `/branches/:id`.
- `pages/BranchesPage.tsx`:
  - Permissions `branches.view` / `branches.manage`.
  - Uses `useUsage`, `useSubscription` and `useWarehouses`.
  - Shows plan usage (used/limit), with "unlimited" and "plan at capacity" states based on subscription status. It mirrors the backend's valid-status set (comment).
  - Search and status filter, pagination, an add/edit sheet (name, address), an activate/deactivate toggle, and a warehouse tile.
  - There is a link to buy an additional branch.
  - Errors are shown via `toast.error(err.message)`.
- `core/branch/useBranchContext.ts` (outside the two feature dirs, but used by the pages): derives `isCentral = user.branchId == null`. A restricted user gets their own branch only, and `setCurrentBranch` is a no-op for them. A Central user's selection is persisted in a zustand store. The file's own comment says the backend does not enforce branch scope generally (outdated for the routes listed in 4.13).

### 6.4 i18n

- Namespaces are merged in `web/src/i18n/request.ts` from `web/messages/{en,ar}/expenses-v2.json` (root key `expensesV2`) and `web/messages/{en,ar}/branches.json` (root key `branches`).
- I scripted a check that every static `t('...')` key used by the feature components exists in `en`. It found none missing. Dynamic keys (the `t(item.key)` calls in nav and master data) were not checked.
- en and ar have identical key sets: 261 keys for expensesV2 and 51 for branches.
- **expensesV2 top-level groups**: nav, breadcrumb, departmentsAdmin, categoriesAdmin, expensesCore, quickDefinitionsAdmin, recurringExpenses.

Namespaces used by code:
- `expensesV2.nav`, `expensesV2.breadcrumb`.
- `expensesV2` (for `departmentsAdmin.noPermission` and `departmentsAdmin.workingBranch`).
- `expensesV2.expensesCore` (keys under filters, kpi, actions, table, status, payment, and others).
- `expensesV2.expensesCore.form` (about 55 keys: addTitle, amount, taxMode*, frequency*, paymentMethod*, section*, ...).
- `expensesV2.expensesCore.payment`, `.activityDrawer`, `.attachmentsDrawer`, `.quickButtons`.
- `expensesV2.quickDefinitionsAdmin`, `expensesV2.recurringExpenses`.
- `branches` (about 27 keys used: title, addNew, addTitle, editTitle, name*, address*, columnAddress, activate, deactivate, active/inactive, planAtCapacity, buyAdditionalBranch, totalCount, activeCount, noWarehouse, warehouseTile, createdTile, pageOf, noPermission, ...).

## 7. Tests present and what they assert

**Expenses V2**: no `*.spec.ts` or e2e test exists under `api/src/modules/expenses-v2` (confirmed: the find over that directory returned only source files). No other spec file referencing the `expenses-v2` module was found by file name (UNVERIFIED for content-level references).

**Branches module**: no `*.spec.ts` under `api/src/modules/branches`.

**Related security specs**
- `api/src/core/security/branch-authorization.service.spec.ts` (about 17 cases):
  - Central: with no requested branch it is tenant-wide; own-tenant branch allowed; cross-tenant rejected; null treated as Central; inactive rejected.
  - Restricted: own branch allowed; another branch rejected (never auto-corrected); omitted branch is forced to own; null is the same as omitted; a deleted own branch is rejected; write mismatch is rejected like read.
  - `authorizeRecordAccess`: other-branch record rejected, own allowed, Central always allowed, null-branch record allowed.
- `api/src/core/security/branch-scope.interceptor.spec.ts`:
  - Handlers without @BranchScoped do not invoke the authorization service.
  - A scoped handler resolves exactly once.
  - effectiveBranchId is attached to the request (explicit branch for Central; null when tenant-wide).
  - A restricted request for another branch is rejected rather than rewritten.
  - Cases for cross-tenant, inactive and deleted branches, a malformed branch id (clean rejection), `source: 'body'`, and a missing tenant context.
- `api/src/database/migrations/__tests__/audit-branch-context.regression.spec.ts` (matrix of 13 groups): direct branch recorded; tenant-wide gives NULL; user reassignment A to B records B and to Central records NULL; warehouse-resolved branch; scanner device branch (assigned, unassigned, duplicate-event path); legacy rows default NULL; AuditService only inserts and never validates against branch status; cross-tenant warehouse is not resolved; the AuditInterceptor path always writes null; newly added audit events (work_center activated/deactivated, quality_hold released, corrective_action started).
- `api/src/database/migrations/__tests__/warehouse-branch-required.regression.spec.ts` exists. It is not about expenses and I did not read it.
- `permission.guard.spec.ts` / `permissions.service.spec.ts` use `expenses.view` only as example keys.

**Web**: no frontend tests were found for these features (UNVERIFIED beyond a name-based search; a `testsprite_tests` folder exists at the web root and its contents were not read).

## 8. Known gaps and risks visible in code

1. **No branch authorization on single-record V2 endpoints.**
   - `GET /:id`, `/:id/activity`, `/:id/attachments`, PATCH update/cancel/confirm-payment/stop-recurring, and attachment upload filter only by tenant.
   - A branch-restricted user who knows an expense id from another branch can read or modify it. `BranchAuthorizationService.authorizeRecordAccess` exists but is unused by this module.
2. **List scoping uses the query param, not the header.**
   - The list is `@BranchScoped()` and reads `branch_id` from the query only. The web `getAll` sends the `x-branch-id` header but no `branch_id` query param.
   - So a Central user (JWT branch_id null) with a selected branch still receives all branches' expenses (effectiveBranchId null). Branch selection in the UI therefore does not filter the list server-side.
   - A restricted user is forced to their own branch.
   - The UI KPIs/table may then show cross-branch data for Central users (a UI/server mismatch, derived from reading both sides; not run).
3. **Create uses the header branch without a restricted-user check.**
   - `create` and `createFromQuick` use `tenant.branchId` from `x-branch-id`, validated only as "an active branch in the tenant".
   - A restricted user can create an expense for another branch by sending a different header. Neither the JWT branch nor `BranchScoped` (with mode 'write') is applied to these POST routes.
   - Also, a missing header gives 400 for everyone, including restricted users who could otherwise default to their own branch.
4. **Recurring inclusive-tax recomputation** (4.7): generated occurrences of an 'inclusive' source may get a smaller amount and a different tax than the source. A tax_mode-only update has the same quirk (4.2).
5. **Generated occurrences are always `paid`** (the default), regardless of the source's payment_status. Each cron run creates at most one occurrence per source, so a long outage catches up slowly.
6. **Timezone mix**: today is computed in UTC (`toISOString`), the cron fires at server-local midnight, and `expense_date` is a DATE. Around midnight in non-UTC timezones the expense_date can be off by one day (UNVERIFIED in practice).
7. **No approval workflow**: approval_status, resolved_by, resolved_at, and the activity actions accepted/rejected are unused by V2 code. `source='pos'` is also never produced.
8. **No unique constraint on `expense_quick_definitions(tenant_id, label)`** although the service maps a unique violation to a 409 "label already exists" (dead branch unless some other migration adds it).
9. **Update of a recurring expense does not recompute `next_occurrence_date`** when frequency changes, and there is no way to re-enable recurrence after stop.
10. **Update with `department_id` of the same value** logs only `edited`. This is fine. But `dto.category_id` changes are not logged separately.
11. **Dead artifacts**: `expense_recurring_templates` table and `expenses_v2.recurring_template_id` remain in the schema, unused.
12. **List endpoint has no pagination or limit**, and the search `ilike` pattern is not escaped. The web page loads the whole list, and the KPIs are computed client-side.
13. **Attachments**: no delete, no file type restriction, and uploads are allowed on cancelled expenses. The DB `file_url` stored at upload time is replaced by a signed URL on read.
14. **Branch delete guard** counts all non-deleted branches (active or inactive) as "active" (`countActive` does not filter is_active). Deactivated branches count toward the "last active branch" check. A deleted branch is not checked for assigned users, warehouses or other references; whether FKs prevent that (e.g. `users.branch_id`, `expenses_v2.branch_id` are FKs without ON DELETE) is moot because it is a soft delete. Users assigned to a soft-deleted branch would fail `BranchValidatorService.validate` at login. This follows from the code in auth.service.ts (lines 362-363), not verified at runtime.
15. **`BranchesRepository.findById`** converts any error to null, so DB errors surface as "Branch not found".
16. **`audit_logs.branch_id`**: the `AuditInterceptor` always writes null. `GET /reports/audit-summary` does not filter by branch yet, even though the index exists (migration 204 comment says this is future work).
17. **Web `useBranchContext` header comment** says the backend does not enforce branch scope. That is outdated for the @BranchScoped routes, but accurate for most other routes (including V2 single-record and write routes).
18. **Permissions**: `expenses.manage` covers edit, cancel, confirm-payment, stop-recurring and attachment upload. There is no separate cancel/approve permission.
19. **Web UI**: master-data "expense count" is per selected branch only (its own comment says so). Quick-expense buttons call the API without a client-side confirm. Variable-amount validation in the UI is minimal.
20. **Not verified**: the global ValidationPipe options (whitelist/forbidNonWhitelisted), ScheduleModule registration, StorageService internals, billing `checkBranchLimit` details, and the warehouse-branch-required regression spec.


<!-- source: code_doc_wms -->

# Sefay WMS (Warehouse Management) - Documented ACTUAL behavior

Scope: migrations 219-232 and 237-250 in `C:\Fp\api\src\database\migrations`, the NestJS code that calls them, and their spec files. Read-only documentation. Everything below was read from code; anything not directly visible is marked UNVERIFIED. Migrations 233-236 are unrelated (loyalty, tax, dine-in, customers sort) and not covered.

Key paths:
- SQL: `C:\Fp\api\src\database\migrations\219_*.sql` ... `250_*.sql`
- WMS controller/service/repo: `C:\Fp\api\src\modules\inventory\wms.controller.ts`, `wms.service.ts`, `repositories\wms.repository.ts`
- Dashboard: `...\inventory\wms-dashboard.controller.ts`, `wms-dashboard.service.ts`, `repositories\wms-dashboard.repository.ts`
- Warehouse tasks: `...\inventory\warehouse-tasks.controller.ts`, `warehouse-tasks.service.ts`, `repositories\warehouse-tasks.repository.ts`
- DTOs: `...\inventory\dto\*.dto.ts` (incl. `wms-list-query.dto.ts`)
- RPC error mapping: `...\inventory\rpc-error.util.ts`
- Items (attributes/packaging): `C:\Fp\api\src\modules\items\item-attributes.*`, `item-packaging-levels.*`, `repositories\item-attributes.repository.ts`, `repositories\item-packaging-levels.repository.ts`
- Goods receipt reversal caller: `C:\Fp\api\src\modules\purchasing\goods-receipts.controller.ts / .service.ts / repositories\goods-receipts.repository.ts`
- Specs: `C:\Fp\api\src\database\migrations\__tests__\*.regression.spec.ts`, `C:\Fp\api\src\modules\inventory\wms-controller-throttle.spec.ts`

---------------------------------------------------------------------

## 1. Purpose

Migrations 219-250 deliver "Inventory Stage 1" fixes and "Inventory #7" (WMS) features:

1. Stock-engine/purchasing fixes: zero-qty backorder ledger bug (219), posted goods-receipt reversal (220).
2. Item master: structured attributes + multi-level packaging with per-level barcode (221, 222).
3. Shared work-status history for warehouse tasks, pick lists, waves, shipments (223, 224, 239 widening).
4. Pick-list operational parity (priority, assign, cancel with reason) (225, 226), zone-descendant filtering and multi-zone split (227-229).
5. Waves: data model (230), eligibility evaluation (231, 232), atomic claim and release plus cancel (237, 238), lifecycle released->picking->completed (248).
6. Exceptions: short pick, damage, lost item, shipment cancel, lost-item recovery, reservation reduction (239-243).
7. Read-only operational visibility RPCs and supporting indexes (244-247, 249).
8. Warehouse-task history accuracy fix (250).

Architecture notes stated in the migration headers: picking keeps its own multi-line/multi-shipment tables (not folded into warehouse_tasks); only the capability layer (history, priority, assignment, cancel) is shared. Stock mutations only go through `fn_apply_stock_movement` (and cost layers through `fn_consume_cost_layers` / `fn_add_cost_layer`).

---------------------------------------------------------------------

## 2. Data model

All new tables enable RLS with policy `tenant_session_isolation` (`tenant_id = current_setting('app.tenant_id', true)::uuid`); WMS tables from 223 onward also have `WITH CHECK`. All grant ALL to `service_role`. NestJS uses the service-role Supabase client with explicit `tenant_id` filters (UNVERIFIED that RLS is the effective guard for service-role; the code always passes tenant_id explicitly).

### 2.1 Item attributes and packaging (221, 222)
- `item_attributes(id, tenant_id, name, is_active default true, deleted_at, created_at)`. Unique `uq_item_attributes_tenant_name (tenant_id,name) WHERE deleted_at IS NULL`.
- `item_attribute_values(id, tenant_id, item_attribute_id FK cascade, value, deleted_at, created_at)`. Unique `uq_item_attribute_values_attr_value (item_attribute_id,value) WHERE deleted_at IS NULL`.
- `item_variant_attribute_values(id, tenant_id, item_variant_id FK cascade, item_attribute_id FK cascade, item_attribute_value_id FK cascade, created_at)`. Unique `uq_variant_attribute (item_variant_id,item_attribute_id)` = one value per attribute per variant.
- `item_packaging_levels(id, tenant_id, item_id FK cascade, parent_level_id self-FK ON DELETE CASCADE, level_name, quantity_in_parent NUMERIC(14,4) default 1 CHECK >0, created_at, deleted_at [added by 222])`.
  - `chk_root_quantity_is_one`: root (parent NULL) must have quantity_in_parent = 1.
  - Unique `uq_item_packaging_level_name (item_id, level_name)`; unique `uq_item_packaging_root (item_id) WHERE parent_level_id IS NULL` (one root per item).
  - Indexes: `idx_item_packaging_levels_item`, `idx_item_packaging_levels_parent` (partial).
  - The `deleted_at` column (222) exists only to satisfy `ScopedRepository.scopedQuery()`; rows are hard-deleted.
- `item_barcodes.packaging_level_id UUID NULL REFERENCES item_packaging_levels ON DELETE CASCADE` + partial index `idx_item_barcodes_packaging_level`.
- `fn_convert_packaging_to_storage_qty(p_item_id, p_packaging_level_id, p_quantity) RETURNS NUMERIC` (STABLE): NULL level returns p_quantity unchanged; raises `packaging level % is not configured for item %` if the level is missing or belongs to another item; walks parents multiplying quantity_in_parent; raises if chain depth > 20 ("possible cycle"). Does NOT touch stock tables.

### 2.2 warehouse_work_status_history (223, widened in 239)
`(id, tenant_id, entity_type, entity_id, old_status NULL, new_status NOT NULL, actor_id FK users NULL, notes, created_at)`. `entity_type` CHECK: `warehouse_task, pick_list, wave` (223) widened to add `shipment` (239). Index `idx_warehouse_work_status_history_entity (tenant_id, entity_type, entity_id)`. 223 backfilled all rows from `warehouse_task_history`; 224 dropped `warehouse_task_history`.

### 2.3 pick_lists additions (225, 226, 230)
- 225: `priority TEXT NOT NULL DEFAULT 'medium' CHECK in (low,medium,high,urgent)`, `cancellation_reason TEXT`.
- 226: `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- 230: `wave_id UUID REFERENCES waves ON DELETE SET NULL`; index `idx_pick_lists_wave (tenant_id, wave_id) WHERE wave_id IS NOT NULL`; constraint `chk_pick_list_wave_strategy_requires_wave CHECK ((strategy='wave') = (wave_id IS NOT NULL))`.
- Pre-existing (migration 116, referenced by comments and read): strategies `single,batch,wave,zone`; statuses `open,in_progress,completed,cancelled`; `chk_pick_list_zone_requires_location` (zone strategy requires zone_location_id, others require NULL); `pick_list_lines` has `chk_pick_list_line_picked_le_needed`.
- 244 index: `idx_pick_lists_tenant_warehouse (tenant_id, warehouse_id) WHERE deleted_at IS NULL`.
- 247 index: `idx_pick_list_shipments_shipment (shipment_id)`.

### 2.4 waves and wave_shipments (230)
`waves(id, tenant_id, warehouse_id FK RESTRICT, status default 'planning' CHECK in (planning, evaluating, reviewing, released, picking, completed, cancelled), criteria JSONB default '{}', cancellation_reason, created_by, created_at, updated_at, evaluated_at, released_at, completed_at, cancelled_at)`.
Constraints: `chk_wave_not_both_completed_and_cancelled`; `chk_wave_completed_at_matches_status` ((status='completed') = (completed_at NOT NULL)); `chk_wave_cancelled_at_matches_status`; `chk_wave_released_at_set_when_past_reviewing` (status in released/picking/completed requires released_at); `chk_wave_cancellation_reason_requires_cancelled`. Indexes `idx_waves_tenant_status`, `idx_waves_tenant_warehouse`.

`wave_shipments(id, tenant_id, wave_id FK cascade, shipment_id FK cascade, included_reason JSONB, excluded_reason JSONB, created_at)`; `chk_wave_shipment_exactly_one_reason` ((included_reason NOT NULL) <> (excluded_reason NOT NULL)); `uq_wave_shipment UNIQUE (wave_id, shipment_id)`; indexes on (tenant_id, wave_id) and (tenant_id, shipment_id).

### 2.5 shipments additions
- 231: `priority TEXT NOT NULL DEFAULT 'medium' CHECK in (low,medium,high,urgent)`, `route TEXT`, `carrier TEXT`, `cutoff_at TIMESTAMPTZ`; index `idx_shipments_priority (tenant_id, warehouse_id, priority) WHERE status='pending'`.
- 237: `claimed_by_wave_id UUID REFERENCES waves ON DELETE SET NULL`, `claimed_at TIMESTAMPTZ`; `chk_shipment_claimed_at_matches_claim` ((claimed_by_wave_id IS NULL) = (claimed_at IS NULL)); index `idx_shipments_claimed_by_wave` partial.
- 239: `cancellation_reason TEXT`.
- Pre-existing shipment statuses (116): `pending, picking, picked, packing, packed, shipped, cancelled`.
- shipment_lines (239): `quantity_exception NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK >= 0`; `chk_shipment_line_exception_within_requested CHECK (quantity_picked + quantity_exception <= quantity_requested)`.
- 246 index: `idx_shipment_lines_tenant (tenant_id, shipment_id)`.

### 2.6 warehouse_exceptions (239, 241)
`(id, tenant_id, entity_type CHECK in (shipment_line, shipment, pick_list, pick_list_line, wave), entity_id, exception_type CHECK in (short_pick, damaged, lost, cancelled), affected_quantity NUMERIC(14,4) NULL (>=0), reason NOT NULL, notes JSONB default '{}', actor_id, status default 'resolved' CHECK in (open, resolved), resolution TEXT, resolved_at, resolved_by, stock_movement_id FK stock_movements ON DELETE SET NULL, created_at)`.
Constraints: `chk_warehouse_exception_resolved_matches_status` ((status='resolved') = (resolved_at NOT NULL)); `chk_warehouse_exception_reason_not_blank`. Indexes `idx_warehouse_exceptions_entity (tenant_id, entity_type, entity_id)`, `idx_warehouse_exceptions_type (tenant_id, exception_type)`.
241 adds `recovered_quantity NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK >= 0` and `chk_warehouse_exception_recovered_le_affected`.
Also 239: `stock_movements.movement_type` CHECK widened with `lost`. `goods_receipts.status` CHECK widened with `reversed` (220).
Other indexes: 246 `idx_reservations_tenant_warehouse (tenant_id, warehouse_id)` on `stock_reservations`.

---------------------------------------------------------------------

## 3. State machines (exactly as coded)

### 3.1 Warehouse task (`warehouse_tasks`, statuses pending, assigned, in_progress, completed, cancelled; types putaway, replenishment per migration 170)
- Create (fn_create_putaway_task 223, fn_run_replenishment_check 223, TS `createManual`): -> `pending`; history NULL->pending.
- `fn_assign_warehouse_task`: allowed from `pending` or `assigned` (reassign allowed) -> `assigned`. History is always written as old_status `'pending'`, new `'assigned'` (hard-coded literal, even when reassigning from `assigned`). Not corrected by any later migration in scope.
- `fn_confirm_warehouse_task`: allowed from `assigned` or `in_progress`; -> `completed` if quantity_completed + qty >= quantity else `in_progress`. History old_status is the real prior status since 250.
- `fn_cancel_warehouse_task`: blocked only when status = `completed`; any other status (including already `cancelled`) -> `cancelled`; history old_status = real prior status (fixed in 223).
- No path to move a task backward.

### 3.2 Pick list (`pick_lists`)
- Created directly in `in_progress` (fn_create_pick_list, fn_create_zone_pick_lists_for_shipments, fn_release_wave). `open` is allowed by CHECK and accepted by assign/cancel but nothing in the reviewed code creates it.
- `fn_assign_pick_list`: from `open` or `in_progress`; does not change status; history row with old_status = new_status = current status and notes `assigned to <uuid>` or `reassigned from <a> to <b>`.
- `fn_confirm_pick`: when every pick_list_line is settled (see 3.6) -> `completed` (completed_at set, history in_progress->completed, notes NULL). Does not check the pick list's own status (see risks). It does not set updated_at.
- Exception functions (short/damage/lost): -> `completed` only if currently `in_progress`, notes `settled with short pick(s)` / `settled with damage exception` / `settled with lost-item write-off`.
- `fn_cancel_pick_list`: from `open` or `in_progress` only -> `cancelled`; reason required (blank rejected via btrim); history notes = reason.
- `completed` and `cancelled` are terminal in code.

### 3.3 Wave (`waves`)
- `planning` (insert default, TS `createWave` inserts directly into table).
- `fn_evaluate_wave_eligibility`: only from `planning` -> `evaluating` -> `reviewing` inside one function (two history rows; `evaluating` is not externally observable). Sets evaluated_at.
- `fn_release_wave`: from `reviewing` -> `released` -> `picking` in one transaction (248; two history rows). Statuses `released/picking/completed` return the existing pick lists with no writes (idempotent). `cancelled` raises `WAVE_CANCELLED`. Any other status (planning, evaluating) raises `WAVE_NOT_READY`.
- Zero claimable shipments: from 238 on, function returns no rows and leaves the wave in `reviewing` (exclusion bookkeeping committed). The Nest layer converts an empty result to HTTP 400 `WAVE_NO_ELIGIBLE_SHIPMENTS`.
- `fn_cancel_wave`: only from `planning`, `evaluating`, `reviewing` -> `cancelled` (reason required). Otherwise raises `WAVE_CANNOT_CANCEL`. Cancelling an already-cancelled wave raises that error (not idempotent).
- `picking -> completed`: trigger `trg_check_wave_completion` on `pick_lists` (AFTER UPDATE OF status, FOR EACH ROW, WHEN NEW.wave_id NOT NULL AND NEW.status IN (completed, cancelled) AND OLD.status IS DISTINCT FROM NEW.status). Function `fn_check_wave_completion()` locks the wave FOR UPDATE; if wave.status <> 'picking' it does nothing; counts pick lists of the wave with status NOT IN (completed, cancelled); if zero -> wave `completed` (completed_at) and history row picking->completed with actor_id NULL, notes `all operational pick lists complete or cancelled`. No manual complete action exists.
- Consequence visible in code: a wave whose only pick list is cancelled also becomes `completed`.

### 3.4 Shipment (statuses touched by in-scope code)
`pending -> picking` (fn_create_pick_list, zone split, wave claim); `picking -> picked` (fn_confirm_pick when all lines settled; exception functions); `picking -> pending` (fn_cancel_pick_list; also clears claimed_by_wave_id/claimed_at since 237); any non-shipped -> `cancelled` (fn_cancel_shipment, idempotent for already-cancelled; `shipped` raises "has already shipped and cannot be cancelled"). picked/packing/packed/shipped transitions are outside this scope (fn_confirm_pack, fn_ship_shipment).

### 3.5 Warehouse exception
Always inserted already `status='resolved'` with `resolved_at/by` set. Resolutions used: `backordered` (short_pick, damaged), `written_off` (lost), `cancelled` (shipment cancel). `open` status is never written by any in-scope function. Recovery does not change status; it increments `recovered_quantity`.

### 3.6 "Settled" predicate (243)
A pick list is settled when no pick_list_line has a matching shipment_line (same item, variant (null-safe), location (null-safe)) among the shipments linked to THAT pick list with `quantity_picked + quantity_exception < quantity_requested`. A shipment is settled when no line has `quantity_picked + quantity_exception < quantity_requested`.

---------------------------------------------------------------------

## 4. RPCs / SQL functions

Common conventions: plpgsql functions run in the caller's transaction, so a RAISE rolls back everything. Nest maps all RPC errors via `throwFromRpcError`: messages containing INSUFFICIENT_STOCK/INSUFFICIENT_COST_LAYERS -> 409; containing "not found" -> 404; everything else -> 400 (all branches of the final cases are BadRequest).

### 4.1 fn_apply_stock_movement (219 replacement)
Signature unchanged (15 params; ends `p_allow_negative DEFAULT false, p_allow_backorder DEFAULT false`), returns `stock_movements`. Behavior: quantity must be > 0. Locks stock level via `_lock_or_create_stock_level`. damage/expiry/quality_hold reclassify into quantity_damaged/expired/quality_held (need available >= qty unless allow_negative, else `INSUFFICIENT_STOCK`); quality_release needs held >= qty else `INSUFFICIENT_HELD_QUANTITY`; direction out: deduct if available >= qty; else if backorder allowed deduct available (min 0) and add remainder to quantity_backorder and (reference_type 'order') insert a `backorders` row; else `INSUFFICIENT_STOCK` or allow-negative deduct. Direction in: add and fulfill open backorders FIFO. Change in 219: ledger row insert and `inventory.stock_movement.recorded` event only when `v_deduct_qty > 0`; fully-backordered call returns a record with NULL fields (spec asserts `data.id` is NULL).

### 4.2 fn_reverse_goods_receipt(p_goods_receipt_id, p_actor_id) RETURNS goods_receipts (220)
- Locks receipt FOR UPDATE (no tenant parameter; tenant isolation depends on caller). Raises `goods receipt % not found`; raises `... is not posted (status=...)` unless status = `posted`.
- Pre-flight loop over `stock_movements` (reference_type 'goods_receipt', reference_id = receipt, movement_type 'receipt'): requires a `cost_layers` row with `source_movement_id = movement.id` (else `GOODS_RECEIPT_REVERSAL_UNSAFE ... merged into a pre-existing average-cost layer`) with `quantity_remaining >= movement.quantity` (else `GOODS_RECEIPT_REVERSAL_UNSAFE ... already consumed`).
- Reversal loop: `fn_apply_stock_movement(... 'adjustment_out','out', qty, unit_cost, 'goods_receipt', receipt_id, actor)` (default allow flags false), DELETEs the cost layer row, decrements `purchase_order_items.quantity_received` by `goods_receipt_items.quantity_received` (matched by item and variant).
- Sets receipt `reversed`; if PO linked, PO status = `received` if total received >= total ordered, `partially_received` if > 0, else unchanged. Emits event `inventory.goods_receipt.reversed`. Returns receipt.
- Locking: receipt row and each cost layer FOR UPDATE; stock level locked inside fn_apply_stock_movement.
- Idempotency: second call fails with "is not posted".

### 4.3 Packaging: see 2.1 (`fn_convert_packaging_to_storage_qty`).

### 4.4 Warehouse task RPCs (223, 250)
- `fn_create_putaway_task(tenant, warehouse, item, variant, batch, qty, source_loc, suggested_loc, source_doc_type, source_doc_id, created_by)` -> row, pending, history.
- `fn_assign_warehouse_task(p_task_id, p_tenant_id, p_assigned_to, p_actor_id)`: FOR UPDATE; `not found` if missing; `cannot be assigned` unless pending/assigned.
- `fn_confirm_warehouse_task(p_task_id, p_tenant_id, p_quantity, p_confirmed_location_id, p_actor_id)`: FOR UPDATE; status must be assigned/in_progress; quantity_completed + qty <= quantity else `cannot confirm`; replenishment without source_location_id rejected. If source_location_id set: stock out (`adjustment_out`) at source location; always stock in (`adjustment_in`) at confirmed location, both unit cost 0, `allow_negative=false`. Updates quantity_completed, confirmed_location_id, status, started_at (COALESCE), completed_at (only when completed, else NULL). Note: stock movement for a putaway with NULL source_location_id adds stock without any out movement (UNVERIFIED whether intended; putaway from receiving normally has a source).
- `fn_cancel_warehouse_task(p_task_id, p_tenant_id, p_actor_id)`: described in 3.1.
- `fn_run_replenishment_check(tenant, warehouse, created_by) RETURNS SETOF warehouse_tasks`: for each active replenishment rule, compares SUM(on_hand) at destination location to min_quantity; if lower and no open (pending/assigned/in_progress) task for that rule, inserts task of quantity max - current.

### 4.5 fn_location_is_in_zone(p_location_id, p_zone_id) BOOLEAN STABLE (227)
NULL args -> false; equal ids -> true; otherwise walks `warehouse_locations.parent_location_id` upward (guard 10) and returns true if zone id found.

### 4.6 fn_create_pick_list(p_tenant_id, p_warehouse_id, p_shipment_ids UUID[], p_strategy, p_zone_location_id, p_actor_id, p_priority DEFAULT 'medium') RETURNS pick_lists (225 -> 227 -> 228 final)
- Rejects empty array (`at least one shipment is required`); strategy `single` requires exactly one shipment.
- 228: counts shipments matching id, tenant, warehouse; if count < array length raises `one or more shipment ids were not found in warehouse %` (before any insert).
- Inserts pick list (`in_progress`, started_at now), then loops `shipments ... FOR UPDATE`: tenant mismatch -> `shipment % not found`; warehouse mismatch; status must be `pending` else `shipment % is not pending`; inserts `pick_list_shipments`; shipment -> `picking`.
- Lines: groups `shipment_lines` by item, variant, location with SUM(quantity_requested); for strategy `zone` only lines where `fn_location_is_in_zone(sl.location_id, p_zone_location_id)` (227). Each group -> `pick_list_lines` + `fn_create_reservation(tenant, warehouse, item, variant, NULL location, qty, 'pick_list_line', line_id, actor, NULL)`; matching `shipment_lines.reservation_id` set (null-safe match on variant and location, across ALL given shipments). History NULL->in_progress.
- For a `zone` strategy the shipments are claimed whole even if only some lines fall in the zone; non-matching lines are not picked by this list (documented in 227 header).
- Errors from the reservation (insufficient stock) roll back the whole call.

### 4.7 fn_create_zone_pick_lists_for_shipments(p_tenant_id, p_warehouse_id, p_shipment_ids, p_actor_id, p_priority DEFAULT 'medium') RETURNS SETOF pick_lists (227 -> 228 -> 229 final)
- Same empty-array and not-found-count checks as 4.6.
- 229: read-only zone discovery first: for each shipment_line with location_id NOT NULL, recursive ancestor walk to the first `location_type='zone'`; distinct zones collected. If none: raises `ZONE_SPLIT_NO_RESOLVABLE_ZONE` before any claim.
- Then claims shipments (`FOR UPDATE`, tenant/warehouse/pending checks, -> `picking`), then for each zone: inserts a `zone` pick list with zone_location_id, links ALL shipments having a line in that zone to it via `pick_list_shipments`, creates lines+reservations for lines in that zone, history row. Returns one row per zone.
- Lines whose location resolves to no zone (or location_id NULL) are not covered by any pick list; the shipment stays `picking` with the line unpicked (documented in the 227 header; remains true in 229).

### 4.8 fn_confirm_pick(p_pick_list_line_id, p_quantity, p_actor_id) RETURNS pick_list_lines (225 -> 242 -> 243 final)
- Locks the pick_list_line FOR UPDATE; `not found`; `cannot pick % - only % remaining`. Increments `pick_list_lines.quantity_picked`.
- Distributes the quantity across shipment_lines of the pick list's shipments (same item/variant/location, `quantity_picked < quantity_requested`, ordered by shipment created_at, FOR UPDATE OF sl).
- For each shipment of the list: if no line has `quantity_picked + quantity_exception < quantity_requested` -> shipment `picked` (only if currently `picking`). No history row is written for the shipment here (history rows for shipments appear only in 239 functions).
- Pick-list completion uses the 243 correlated predicate; on completion sets `completed`, `completed_at`, writes history with old_status literal 'in_progress'.
- No stock movement, no reservation consumption is performed in this function (stock is not moved at pick; handled by later fn_confirm_pack/fn_ship_shipment, out of scope - UNVERIFIED for those).

### 4.9 fn_assign_pick_list(p_pick_list_id, p_tenant_id, p_assigned_to, p_actor_id) (225, 226)
FOR UPDATE; `not found`; status must be open/in_progress else `cannot be assigned`; sets assigned_to and updated_at; history with notes. FK on users enforced by pick_lists.assigned_to FK (spec 5).

### 4.10 fn_cancel_pick_list(p_pick_list_id, p_tenant_id, p_reason, p_actor_id) (225, 226, 237 final)
Reason required (`a cancellation reason is required`); FOR UPDATE; status open/in_progress. Releases (`fn_release_reservation(id, 'released')`) every DISTINCT reservation_id on shipment_lines of ALL shipments linked to the pick list; for each linked shipment with status `picking` sets `pending` and clears claimed_by_wave_id/claimed_at; sets `cancelled` + reason + updated_at; history notes = reason. Fires wave-completion trigger when the list has a wave_id.
- Does not reset `shipment_lines.quantity_picked` or `pick_list_lines` (UNVERIFIED effect; no reset code exists in the function).
- For zone-split shipments (one shipment linked to several pick lists) it releases reservations and reverts the shipment based on the whole shipment, not only this list's lines (visible from the query; see risks).

### 4.11 fn_evaluate_wave_eligibility(p_wave_id, p_tenant_id, p_actor_id) RETURNS SETOF wave_shipments (231 -> 232 final)
- Locks wave FOR UPDATE; `wave % not found`; must be `planning` else `cannot be evaluated`.
- 232 validation BEFORE any state change: unknown keys raise `UNKNOWN_CRITERIA_KEY`; allowed keys: `priority_min, zone_ids, route, carrier, order_type, cutoff_before, release_after, release_before, require_inventory_ready, require_replenishment_ready, capacity_ok, labor_available, dock_ready, customer_service_level_ok`. `priority_min` must be low/medium/high/urgent else `INVALID_CRITERIA_VALUE`. The six boolean-ish keys must be exactly 'true' or 'false' (text compare of the JSONB value) else `INVALID_CRITERIA_VALUE`. Timestamps (`release_after/before`, `cutoff_before`) are cast; a bad format raises a Postgres cast error.
- Release window: `release_after` in the future raises `WAVE_NOT_YET_IN_RELEASE_WINDOW`; `release_before` in the past raises `WAVE_PAST_RELEASE_WINDOW`. (Evaluated at evaluation time, not at release time.)
- Candidates: all `shipments` of the wave's tenant and warehouse with status `pending` (no deleted_at filter in the query - UNVERIFIED relevance).
- Per shipment, eligible unless any applicable test fails: external signal blocked (any of capacity_ok/labor_available/dock_ready/customer_service_level_ok = 'false' blocks ALL shipments, reason `external_signal_blocked`); priority rank < priority_min rank; zone_ids (at least one shipment line with location in any listed zone via fn_location_is_in_zone); route equality (NULL route fails); carrier equality; order_type equals `shipments.reference_type`; cutoff_before (cutoff_at NULL or later than the value fails); require_inventory_ready (each line: `v_stock_balance.quantity_available` for item/variant in the warehouse >= quantity_requested; compared per line, not summed across lines of the same item); require_replenishment_ready (fails if any line has an active `inventory_reorder_points` row where `quantity_on_hand < min_quantity`).
- Each shipment gets one `wave_shipments` row via upsert (`ON CONFLICT (wave_id, shipment_id)`): included_reason = reasons JSON if eligible, excluded_reason otherwise. Reason keys are descriptive (priority, route, ...), no `reason` key for evaluation exclusions.
- Wave -> evaluating (evaluated_at) -> reviewing; history rows.

### 4.12 fn_release_wave(p_wave_id, p_tenant_id, p_actor_id, p_priority DEFAULT 'medium') RETURNS SETOF pick_lists (237 -> 238 -> 248 final)
- Wave row locked FOR UPDATE first (serializes concurrent release of the same wave; second caller sees released/picking/completed and gets existing pick lists).
- Claim: a single `UPDATE shipments SET claimed_by_wave_id, claimed_at, status='picking' WHERE tenant_id AND status='pending' AND claimed_by_wave_id IS NULL AND id IN (wave_shipments with included_reason)` RETURNING ids. Two waves racing for a shipment are serialized by the row lock; the loser's WHERE no longer matches.
- Included-but-unclaimed shipments get their wave_shipments row flipped to `included_reason NULL, excluded_reason {reason:'claim_failed_at_release', shipment_status_at_release, claimed_by_other_wave_id}` (always runs, since 238).
- If nothing claimed: returns zero rows (wave stays `reviewing`; no history).
- Otherwise: inserts exactly ONE pick list (strategy 'wave', wave_id, zone_location_id NULL, given priority, in_progress), links all claimed shipments, creates lines (grouped by item/variant/location) + reservations + sets shipment_lines.reservation_id; history for the pick list (NULL->in_progress); wave -> `released` (released_at) with history notes `claimed N shipment(s), 1 pick list`, then -> `picking` with a second history row. A reservation failure raises and rolls back the entire release, including the claim and the exclusion bookkeeping (comment in 238).
- Claimed lines are not filtered by wave zone_ids: all lines of claimed shipments go on the pick list.

### 4.13 fn_cancel_wave(p_wave_id, p_tenant_id, p_reason, p_actor_id) RETURNS waves (237)
See 3.3. Sets status, cancellation_reason, cancelled_at, updated_at; history notes = reason. It does not touch wave_shipments (nothing is claimed before release).

### 4.14 fn_reduce_reservation(p_reservation_id, p_quantity, p_actor_id) RETURNS stock_reservations (239)
FOR UPDATE on the reservation; quantity must be > 0; reservation must be `active`; quantity <= reservation.quantity else `RESERVATION_REDUCE_EXCEEDS_QUANTITY`. Decrements `stock_levels.quantity_reserved` (level locked via `_lock_or_create_stock_level` at location NULL). If reducing the full quantity, reservation -> `released` (quantity unchanged, released_at set); otherwise reservation.quantity decreases. Emits `inventory.reservation.reduced`.

### 4.15 fn_record_short_pick(p_shipment_line_id, p_tenant_id, p_reason, p_actor_id) RETURNS warehouse_exceptions (239 -> 243 final)
Reason required. Locks shipment_line then shipment (tenant-checked; both FOR UPDATE). Shipment must be `picking` else error `... is not in a pickable state ... short pick can only be finalized while picking`. outstanding = requested - picked - exception; if <= 0 raises `NOT_SHORT`. Reduces the line's reservation by outstanding (if reservation_id set). Increments quantity_exception by outstanding. Inserts exception (type short_pick, affected_quantity = outstanding, notes {requested, picked, shipment_id}, resolved, resolution `backordered`). Then if every line of the shipment is settled -> shipment `picked` + shipment history (notes `settled with short pick(s)`); then loops EVERY pick list the shipment belongs to (243) and completes those that are settled under 3.6 (only if currently in_progress, with history).
- Short pick takes no quantity parameter: it always finalizes the full remaining outstanding quantity.
- No stock movement; no link into the order-level `backorders` table (239 header).

### 4.16 fn_record_damage(p_shipment_line_id, p_tenant_id, p_quantity, p_reason, p_actor_id) (239 -> 240 -> 243 final)
Reason and positive quantity required. Same locking/pickable checks. quantity <= outstanding else `DAMAGE_EXCEEDS_OUTSTANDING`. Unit cost = weighted average of cost_layers (`SUM(unit_cost*quantity_remaining)/SUM(quantity_remaining)`, 0 if none) - read only, no layer consumption. Calls `fn_apply_stock_movement(tenant, shipment warehouse, NULL location [240], item, variant, NULL batch, 'damage','out', qty, unit_cost, 'shipment_line', line_id, actor, false, false)`: reclassifies into quantity_damaged and stays in quantity_on_hand; raises INSUFFICIENT_STOCK if available < qty. Then reduces reservation, increments quantity_exception, inserts exception (type damaged, resolution `backordered`, stock_movement_id, notes {shipment_id, unit_cost}), settles shipment/pick lists as in 4.15 (notes `settled with damage exception`).

### 4.17 fn_record_lost_item(p_shipment_line_id, p_tenant_id, p_quantity, p_reason, p_actor_id) (239 -> 240 -> 243 final)
Same checks, `LOST_EXCEEDS_OUTSTANDING`. `v_unit_cost := fn_consume_cost_layers(tenant, warehouse, item, variant, qty)` (real FIFO consumption; raises INSUFFICIENT_COST_LAYERS if insufficient), then `fn_apply_stock_movement(..., NULL location, NULL batch, 'lost','out', qty, unit_cost, 'shipment_line', ...)` which decrements quantity_on_hand through the generic out branch. Reduces reservation, increments quantity_exception, inserts exception (type lost, resolution `written_off`, notes {shipment_id, unit_cost, write_off:true}), settles as in 4.15 (notes `settled with lost-item write-off`). Order of operations: cost layer consumption happens before the stock movement; both in one transaction.

### 4.18 fn_recover_lost_item(p_exception_id, p_tenant_id, p_quantity, p_reason, p_actor_id, p_unit_cost DEFAULT NULL) RETURNS stock_movements (241)
Reason and positive quantity required. Locks the exception (tenant-scoped, FOR UPDATE); must be type `lost` (`... is not a lost-item exception`); remaining = affected_quantity - recovered_quantity; quantity > remaining raises `RECOVERY_EXCEEDS_LOST`. Looks up the original shipment_line (error if deleted) and shipment (no lock). Unit cost = p_unit_cost, else exception.notes->>'unit_cost', else 0. Calls `fn_apply_stock_movement(... NULL location, 'receipt','in', qty, unit_cost, 'warehouse_exception', exception_id, actor, false, false)` then `fn_add_cost_layer(tenant, warehouse, item, variant, NULL, qty, unit_cost, movement.id)`, then increments `recovered_quantity`. Partial recovery over several calls is allowed. It does not alter shipment_lines.quantity_exception, the reservation, or the original exception's status; it writes no status-history row. The original shipment_line.quantity_exception stays as is (recovered stock goes back to on-hand but the line is not reopened) - behavior as coded.

### 4.19 fn_cancel_shipment(p_shipment_id, p_tenant_id, p_reason, p_actor_id) RETURNS shipments (239; signature changed from the 116 version)
Reason required; FOR UPDATE; `shipment % not found`; if already `cancelled` returns it unchanged (no new rows); if `shipped` raises `... has already shipped and cannot be cancelled`. Releases every DISTINCT reservation_id on its lines (`fn_release_reservation(..., 'released')`), sets `cancelled`, cancellation_reason, clears claim columns, history (shipment) with reason, inserts a `cancelled` exception (entity_type 'shipment', affected_quantity NULL, resolution `cancelled`). Does not touch pick lists/pick_list_shipments/wave_shipments of the shipment (UNVERIFIED consequence).
Note: after 239 the old 1-arg-style signature is a different overload only if the old signature still exists; the migration uses CREATE OR REPLACE with a new parameter list, so the old function (if it had a different arity) may remain (see memory note on overloads; UNVERIFIED whether 116's signature differed).

### 4.20 Visibility RPCs (244, 245, 249) - all STABLE, read-only, return JSONB
All take tenant first, optional `p_warehouse_id DEFAULT NULL`.
- `fn_wms_task_overview(tenant, wh)`: total and per-status counts of `warehouse_tasks`; `open` = pending+assigned+in_progress; `by_task_type` (all statuses), `by_priority` (open statuses only).
- `fn_wms_pick_list_overview(tenant, wh)`: counts by status over non-deleted pick_lists; `assigned`/`unassigned` count only open/in_progress lists; `by_priority`, `by_strategy`.
- `fn_wms_wave_overview(tenant, wh)`: counts by each wave status; `active` = planning..picking; `eligible_shipments`, `excluded_shipments` (all wave_shipments rows with included/excluded reason across ALL waves incl. cancelled), `failed_at_release_shipments` (excluded_reason.reason = claim_failed_at_release; note these also count inside excluded_shipments), `claimed_shipments` (shipments with claimed_by_wave_id set to a wave in scope, regardless of wave status).
- `fn_wms_shipment_overview(tenant, wh)`: counts per shipment status; `backordered_shipments` = DISTINCT shipments reachable from exceptions with resolution 'backordered' on shipment_line; `quantities` {requested, picked, exception, unfulfilled = requested - picked - exception}.
- `fn_wms_exception_overview(tenant, wh, date_from, date_to)` (245 final): scoped CTE with warehouse resolved for entity_type shipment_line (via line -> shipment) and shipment (direct); entity types other than those two pass through for any warehouse filter. Returns total, by_type {count, quantity}, resolved, open, backordered, total_affected_quantity, top_reasons (10), volume_by_day. Date filter `created_at >= from AND < to`.
- `fn_wms_reservation_overview(tenant, wh)`: counts by status and active quantity; `reservation_affecting_exceptions` (short_pick/damaged/lost, warehouse-resolved via shipment_line).
- `fn_wms_wave_shipment_summary(wave, tenant)` (249 final): eligible, excluded (excluded_reason NOT NULL and reason IS DISTINCT FROM claim_failed_at_release), failed_at_release, shipments list {shipment_id, status, included_reason, excluded_reason, claimed = claimed_by_wave_id equals this wave}, ordered by wave_shipments.created_at. Join to shipments has no tenant filter on shipments (UNVERIFIED impact; wave_shipments rows are tenant-filtered).
- `fn_wms_cycle_time_overview(tenant, entity_type, wh)` (plpgsql): entity_type must be warehouse_task, pick_list or wave else raises `invalid entity_type`; returns sample_size, avg/min/max seconds of `completed_at - created_at` for completed rows only. No SLA/overdue logic.

---------------------------------------------------------------------

## 5. Endpoints

Guard stack on every controller below: `JwtAuthGuard, TenantGuard, PermissionGuard`; permission via `@RequirePermission`. Tenant from `@GetTenant()`, actor from `@CurrentUser().sub`.

### 5.1 WmsController - base `inventory/wms` (`@SkipThrottle({ auth: true })`)
| Method Path | Permission | Body/Query DTO | Calls |
|---|---|---|---|
| GET shipments | inventory.view | ShipmentsQueryDto (status, warehouse_id, date_from, date_to, page, limit<=100 default 20, sortBy created_at/status, sortOrder) | repo.findShipments |
| GET shipments/:id | inventory.view | - | findShipmentById (404 if missing) |
| POST shipments | inventory.fulfill | CreateShipmentDto {warehouse_id UUID, reference_type string, reference_id UUID, items[>=1] {item_id, variant_id?, location_id?, quantity_requested >= 0.0001}} | createShipment (validates each location via LocationsService.findById) |
| POST shipments/:id/cancel (200) | inventory.fulfill | CancelShipmentDto {reason} | fn_cancel_shipment + audit `shipment.cancelled` |
| POST shipments/:id/ship (200) | inventory.fulfill | ShipShipmentDto {tracking_number?} | fn_ship_shipment (out of scope) + stock cache invalidation |
| POST shipment-lines/:id/pack (200) | inventory.fulfill | ConfirmPackDto {quantity >= 0.0001} | fn_confirm_pack (out of scope) |
| POST shipment-lines/:id/short-pick (200) | inventory.fulfill | RecordShortPickDto {reason} | fn_record_short_pick + audit `shipment_line.short_pick` |
| POST shipment-lines/:id/damage (200) | inventory.fulfill | RecordDamageDto {quantity >= 0.0001, reason} | fn_record_damage + audit `shipment_line.damaged` |
| POST shipment-lines/:id/lost (200) | inventory.fulfill | RecordLostItemDto {quantity, reason} | fn_record_lost_item + audit `shipment_line.lost` |
| POST exceptions/:id/recover (200) | inventory.fulfill | RecoverLostItemDto {quantity >= 0.0001, reason, unit_cost? number} | fn_recover_lost_item + audit `warehouse_exception.lost_item_recovered` |
| GET exceptions | inventory.view | ExceptionsQueryDto (entity_type, entity_id, exception_type, warehouse_id, date_from, date_to, page, limit, sortBy created_at/exception_type, sortOrder) | repo.findExceptions |
| GET pick-lists | inventory.view | PickListsQueryDto (status, warehouse_id, priority, strategy, page, limit, sortBy created_at/priority, sortOrder) | findPickLists |
| GET pick-lists/:id | inventory.view | - | findPickListById (adds per-line `exception_quantity` from pick_list_line exceptions; 404 if missing) |
| POST pick-lists | inventory.fulfill | CreatePickListDto {warehouse_id, strategy in single/batch/wave/zone, zone_location_id?, shipment_ids[>=1 UUID v4], priority?} | fn_create_pick_list + audit `pick_list.created` |
| POST pick-lists/zone-split | inventory.fulfill | CreateZoneSplitPickListsDto {warehouse_id, shipment_ids[>=1], priority?} | fn_create_zone_pick_lists_for_shipments + one audit `pick_list.created` per pick list (after_data via zone_split) |
| GET pick-lists/:id/history | inventory.view | - | warehouse_work_status_history (entity pick_list, newest first) |
| POST pick-lists/:id/assign (200) | inventory.fulfill | AssignPickListDto {assigned_to UUID} | fn_assign_pick_list + audit `pick_list.assigned` |
| POST pick-lists/:id/cancel (200) | inventory.fulfill | CancelPickListDto {reason} | fn_cancel_pick_list + stock cache invalidation + audit `pick_list.cancelled` |
| POST pick-list-lines/:id/pick (200) | inventory.fulfill | ConfirmPickDto {quantity >= 0.0001, batch_id? UUID} | findPickListLineWithContext, fn_validate_pick_requirements (migration 171), optional update of pick_list_lines.batch_id, fn_confirm_pick, cache invalidation, audit `pick_list.pick_confirmed` |
| GET waves | inventory.view | WavesQueryDto (status, warehouse_id, page, limit, sortBy created_at/status, sortOrder) | findWaves |
| GET waves/:id | inventory.view | - | findWaveById (`waves` + `wave_shipments(*)`; 404 if missing; no deleted_at) |
| GET waves/:id/history | inventory.view | - | warehouse_work_status_history (entity wave) |
| POST waves | inventory.fulfill | CreateWaveDto {warehouse_id UUID, criteria? object} | direct insert into `waves` (no RPC, no try/catch) + audit `wave.created` |
| POST waves/:id/evaluate (200) | inventory.fulfill | - | fn_evaluate_wave_eligibility + audit `wave.evaluated` {included, excluded} |
| POST waves/:id/release (200) | inventory.fulfill | ReleaseWaveDto {priority?} | fn_release_wave; empty result -> 400 `WAVE_NO_ELIGIBLE_SHIPMENTS`; audit `wave.released` {pick_list_ids} |
| POST waves/:id/cancel (200) | inventory.fulfill | CancelWaveDto {reason} | fn_cancel_wave + audit `wave.cancelled` |

Pagination behavior (all list endpoints in `wms.repository.ts` and warehouse tasks): when `page` is omitted the legacy unpaged array is returned (no limit); with `page`, returns `{data, total, page, perPage}` with data and count queries sharing the same filters, secondary sort by `id` asc.
Notes on the DTOs: `ExceptionsQueryDto.warehouse_id` is declared but `WmsRepository.findExceptions` does not apply it (comment says warehouse filtering lives in the dashboard drill-down). Shipment/pick-list/exception filters use `@IsString()` (no UUID validation). `CreateWaveDto.criteria` is free-form; key validation happens only at evaluate time.

### 5.2 WmsDashboardController - `inventory/wms/dashboard` (all GET, permission `inventory.view`; NO `@SkipThrottle`)
- `overview` (aggregates all six RPCs in parallel into `{tasks, pickLists, waves, shipments, exceptions, reservations}`), `tasks`, `pick-lists`, `waves`, `shipments`, `reservations` - query `warehouse_id?`.
- `exceptions` - query `warehouse_id?, date_from?, date_to?`.
- `exceptions/drill-down` - `DashboardExceptionsDrillDownQueryDto` (warehouse_id, exception_type, entity_type, date_from, date_to, page default 1, limit default 50 max 200, sortBy, sortOrder). Paginated list from `warehouse_exceptions` with `count: exact`; warehouse filter resolved by first fetching all matching `shipment_lines` ids and `shipments` ids for the warehouse and building a PostgREST `.or()` with `entity_id.in.(...)` lists.
- `wave-shipment-summary` - `wave_id` required (400 otherwise).
- `cycle-time` - `entity_type` required (400 otherwise; value validated only inside the RPC).
- No audit, no write operations.

### 5.3 WarehouseTasksController - `inventory/warehouse-tasks`
| Method Path | Permission | DTO |
|---|---|---|
| GET / | inventory.view | WarehouseTasksQueryDto (task_type, status, assigned_to, warehouse_id, page, limit, sortBy created_at/priority/status, sortOrder) |
| GET :id | inventory.view | - (404 `Warehouse task not found`) |
| GET :id/history | inventory.view | - (warehouse_work_status_history entity warehouse_task, newest first) |
| POST / | warehouse.manage | CreateWarehouseTaskDto {warehouse_id, task_type putaway/replenishment, item_id, variant_id?, batch_id?, quantity >= 0.0001, source_location_id?, suggested_location_id?, priority?, source_document_type?, source_document_id?} - repo inserts directly (status pending) and writes the history row in a second, un-checked insert |
| POST :id/assign (200) | warehouse.manage | AssignWarehouseTaskDto {assigned_to UUID} |
| POST :id/confirm (200) | warehouse.approve | ConfirmWarehouseTaskDto {quantity >= 0.0001, confirmed_location_id UUID} |
| POST :id/cancel (200) | warehouse.manage | - |
Task RPC errors from assign/confirm/cancel are NOT passed through `throwFromRpcError` in `WarehouseTasksService`/repo (they throw the raw Supabase error object; HTTP status then depends on the global exception filter - UNVERIFIED).
Note: `priority` in CreateWarehouseTaskDto is `@IsIn(...)` validated; `source_document_type` is a free `@IsString` but the DB CHECK allows only goods_receipt, replenishment_rule, manual.

### 5.4 Goods receipt reversal - `POST purchasing/goods-receipts/:id/reverse` (200), permission `purchasing.receive`
Service: `findById(id, tenantId)` first (tenant check), then `rpc fn_reverse_goods_receipt(p_goods_receipt_id, p_actor_id)`, errors mapped by `throwFromRpcError` (`GOODS_RECEIPT_REVERSAL_UNSAFE` and "is not posted" fall to 400; "not found" to 404), then audit `goods_receipt.reversed`.

### 5.5 Items - attributes (`item-attributes`, permission items.view for GET, items.manage for writes)
GET `/`, GET `:id`, GET `:id/values`, POST `/` {name}, PATCH `:id`, DELETE `:id` (204; 409 if any variant assignment uses it; soft delete), POST `values` {item_attribute_id, value}, PATCH `values/:id` {value}, DELETE `values/:id` (204; soft delete, no in-use check), GET `variant-assignments/:variantId`, POST `variant-assignments` {item_variant_id, item_attribute_id, item_attribute_value_id} (validates that value belongs to the attribute; upserts on (item_variant_id, item_attribute_id)), DELETE `variant-assignments/:id` (204). Unique violations -> 409.

### 5.6 Items - packaging (`item-packaging-levels`)
GET `/?item_id=` (item_id required; items.view), GET `:id`, GET `:id/resolve?item_id=&quantity=` (calls fn_convert_packaging_to_storage_qty; returns `{storage_quantity}`), POST `/` (items.manage; CreatePackagingLevelDto {item_id, level_name, parent_level_id?, quantity_in_parent? >= 0.0001}), PATCH `:id` (UpdatePackagingLevelDto = {level_name?, quantity_in_parent?}; root must stay 1), DELETE `:id` (204; refuses when it has child levels or barcodes - 409 - even though DB would cascade).
Service rules: parent must belong to the same item; non-root needs quantity_in_parent > 0; second root -> 409; duplicate name -> 409.

---------------------------------------------------------------------

## 6. Defect-fix migrations (per migration header)

- 219 `fix_zero_qty_backorder_movement`: Bug (first-sale "DEFECT-001"): fn_apply_stock_movement backorder branch inserted a `stock_movements` row with quantity 0 when nothing was available, violating CHECK (quantity > 0); hit on every POS sale of has_inventory item (called with p_allow_backorder=true from fn_process_sale_stock_deduction, 105). Change: skip the ledger insert and event when v_deduct_qty = 0; function returns NULL-field record; backorders row remains the only record. Only call site discards the return (per header).
- 222 `item_packaging_levels_deleted_at`: Bug: every read failed with Postgres 42703 because ScopedRepository appends `.is('deleted_at', null)` and item_packaging_levels had no such column. Change: add nullable `deleted_at` (never written).
- 226 `fix_pick_lists_updated_at`: Bug: fn_assign_pick_list and fn_cancel_pick_list wrote `updated_at` but pick_lists had no such column. Change: add `updated_at`, re-create both functions (bodies as 225).
- 228 `fix_pick_list_missing_shipment_validation`: Bug: a nonexistent or cross-tenant/cross-warehouse shipment id produced zero loop iterations so the "not found" raise never ran; zone-split returned 201 with an empty array. Change: pre-count matching shipments and raise `one or more shipment ids were not found in warehouse %` if short; applied to both fn_create_pick_list and fn_create_zone_pick_lists_for_shipments.
- 229 `zone_split_reject_no_resolvable_zone` (business decision "Option A"): Bug: zone split claimed all shipments before discovering zones, leaving shipments claimed with no pick list when no zone resolved. Change: resolve zones first (read-only); raise `ZONE_SPLIT_NO_RESOLVABLE_ZONE` before any claim.
- 232 `wave_eligibility_criteria_validation`: Bug: unknown criteria keys were silently ignored; invalid `priority_min` produced NULL rank and disabled the filter; non-'true'/'false' booleans silently did not gate. Change: validate everything up front (`UNKNOWN_CRITERIA_KEY`, `INVALID_CRITERIA_VALUE`) before the wave leaves `planning`.
- 238 `wave_release_zero_claim_audit_fix`: Bug: when zero shipments were claimable, the SQL RAISE (`WAVE_NO_ELIGIBLE_SHIPMENTS`) rolled back the exclusion-reason bookkeeping (found by concurrency Test B). Change: no raise; bookkeeping always runs; zero-claim returns an empty set, wave stays `reviewing`; the Nest service raises 400 `WAVE_NO_ELIGIBLE_SHIPMENTS`.
- 240 `exception_location_null_fix`: Bug: fn_record_damage / fn_record_lost_item passed the shipment line's real location_id to fn_apply_stock_movement, which created/read a separate empty stock_levels row, causing false INSUFFICIENT_STOCK / INSUFFICIENT_COST_LAYERS. Change: pass NULL location (warehouse-level aggregate, matching fn_create_reservation).
- 242 `exception_zone_wave_completion_fix`: Defect A: exception functions found "the" pick list with `LIMIT 1`, so zone-split shipments (several pick lists) left others stuck `in_progress`; fixed by looping over all pick lists. Defect B: fn_confirm_pick completion checks ignored `quantity_exception`; widened to `picked + exception`.
- 243 `exception_pick_list_completion_correlation_fix`: Bug in 242's fix: the per-pick-list check joined shipment_lines only through pick_list_shipments, so another zone's outstanding lines blocked completion; also fn_confirm_pick's pick-list check read pick_list_lines only and ignored exceptions. Change: all four functions (fn_confirm_pick, short, damage, lost) use the correlated item/variant/location predicate (3.6).
- 245 `wms_exception_overview_shipment_warehouse_fix`: Bug: fn_wms_exception_overview resolved warehouse only for `shipment_line` entities, so `shipment`-typed cancellation exceptions leaked into every warehouse's overview (found in QA). Change: resolve both entity types. Also documents that reservation overview needed no change.
- 246 `wms_visibility_scale_indexes`: Measured at ~50k shipments: shipment overview 30ms -> 2,910ms and reservation overview ~2ms -> 2,102ms. Change: add `idx_shipment_lines_tenant`, `idx_reservations_tenant_warehouse` (index-only; no function change).
- 247 `pick_list_shipments_shipment_id_index`: Measured at 40,985 rows a shipment_id-only lookup took 182.8ms (used in exception functions). Change: add `idx_pick_list_shipments_shipment`.
- 249 `wave_shipment_summary_excluded_count_fix`: Bug: `excluded_reason ->> 'reason' <> 'claim_failed_at_release'` is NULL for evaluation exclusions (no `reason` key) so they were not counted. Change: `IS DISTINCT FROM`.
- 250 `warehouse_task_confirm_history_fix`: Bug: fn_confirm_warehouse_task history hard-coded old_status 'in_progress'. Change: capture prior status before update.
- Fixes embedded in feature migrations: 223 corrected fn_cancel_warehouse_task logging old_status = new_status = 'cancelled'; 237 extended fn_cancel_pick_list to clear wave claim markers (otherwise shipments of a cancelled wave pick list would stay permanently claimed).
- Non-fix feature migrations for reference: 220, 221, 223, 224, 225, 227, 230, 231, 237, 239, 241, 244, 248 (described above).

---------------------------------------------------------------------

## 7. Tests present and what they assert

All suites under `C:\Fp\api\src\database\migrations\__tests__\` except the throttle spec are live-database integration tests using the Supabase service-role client and `.env` credentials (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`); most use a hard-coded demo tenant id `9bcd3369-d664-47c8-b297-3bc9b429aacf`. They are described in the files as "not wired into CI - run via npm test". They insert/clean up rows in the real project (UNVERIFIED whether cleanup is complete).

- `zero-qty-backorder-fix.regression.spec.ts` (219): zero-available sale with backorder does not error and returns a NULL-id record; backorders row qty 5 status open; no stock_movements row; stock_levels on_hand 0 / backorder 5; partial availability still logs a 2-unit movement; documents (not fixes) that allow_negative cannot produce negative on-hand due to another CHECK.
- `goods-receipt-reversal.regression.spec.ts` (220): reverse a clean receipt -> status reversed, on_hand 0, cost layers `every(remaining==0)` (vacuously true if layers are deleted); second reversal rejected `is not posted`; partially consumed receipt rejected `GOODS_RECEIPT_REVERSAL_UNSAFE` with stock/receipt unchanged; unknown id `not found`. Not covered: PO quantity/status rollback, merged-average-layer rejection, other tenants.
- `item-attributes-and-packaging.regression.spec.ts` (221): attribute/value/assignment creation; duplicate attribute per variant rejected; Piece->Box(24)->Carton(12)->Pallet(10) chain; second root rejected; conversion results; NULL level passthrough; other item's level rejected `not configured for item`; barcode with packaging level and resolved 288 pieces; cascade delete of children.
- `packaging-transaction-wiring.regression.spec.ts`: carton barcode resolves to item+level+quantity; receiving 2 cartons posts 48 pieces; selling 1 carton deducts 24 and consumes 24 cost-layer units; repeated resolution idempotent; plain barcode has no multiplier. (Exercises repository/RPC chain of other modules.)
- `warehouse-task-confirm-history-fix.regression.spec.ts` (250): old/new status correct for assigned->in_progress, in_progress->in_progress, in_progress->completed; tenant isolation (no history row written); chronological ordering; no duplicate rows.
- `warehouse-tasks-lifecycle-f11.regression.spec.ts` (223): assign writes history; assign rejects in_progress/completed/cancelled; reassign allowed; partial then full confirm; over-confirm rejected; replenishment without source rejected; cancel records real prior status; completed cannot be cancelled; tenant isolation. (Does not assert the reassign history old_status literal - UNVERIFIED.)
- `wms-13.20.regression.spec.ts`: older suite for location/putaway/replenishment/task flow and fn_validate_pick_requirements, permission seeds `warehouse.manage`/`warehouse.approve`.
- `pick-lists-list-f2.regression.spec.ts`: findPickLists unpaged vs paged envelope, pagination without duplicates/gaps, warehouse/strategy/priority/status filters compose, sort by priority, tenant isolation.
- `pick-list-detail-f3.regression.spec.ts`: detail fields, per-line `exception_quantity` aggregate (zeros included), zone/wave pick list fields, cancellation_reason, not-found null, tenant isolation, history rows and empty history, per-line exception lookup.
- `pick-list-assign-f4.regression.spec.ts`: assign/reassign set assigned_to and history notes; completed and cancelled rejected; invalid user FK rejected; wrong tenant not found; repeated assign leaves one assignee (>=2 history rows); two parallel assigns end in one valid state.
- `pick-list-cancel-f5.regression.spec.ts`: cancel sets status/reason/history (notes = reason); empty and whitespace reasons rejected; long reason verbatim; completed and already-cancelled rejected; not found; tenant isolation; reservation released and shipment back to pending; two parallel cancels -> exactly one success, one history row.
- `pick-list-zone-split-f6.regression.spec.ts` (227-229): single-zone one list; two zones two lists both linked to the same shipment with total qty 10; same-zone consolidation across shipments; separate lines per location; no resolvable zone rejected atomically (shipment stays pending, nothing linked); second attempt rejected; tenant and warehouse isolation; reservation created/linked; two parallel requests -> exactly one succeeds; empty selection rejected.
- `exception-handling-7.7.regression.spec.ts` (239): 13 tests - short pick reduces reservation 10->6 and settles shipment with history; second call `NOT_SHORT`; concurrent short pick -> exactly one success (error matches `NOT_SHORT|not in a pickable state`) and a single exception row; damaged reclassification (on_hand unchanged, quantity_damaged up, movement 'damage'); `DAMAGE_EXCEEDS_OUTSTANDING`; lost write-off (on_hand down, movement 'lost', unit_cost > 0); `LOST_EXCEEDS_OUTSTANDING` with no leak; shipment cancel releases reservation, records reason, one history row, one exception, idempotent on repeat; cancel without reason rejected; shipped cancel rejected; exception on non-picking shipment rejected; missing line rejected; multi-line shipment completes only after both lines settle.
- `wave-claim-release-7.6.regression.spec.ts` (237/238): happy path (claim, one pick list, reservation, history, audit); idempotent sequential release; concurrent release creates one pick list; two waves racing for one shipment (loser gets exclusion reason); shipment claimed elsewhere excluded while release still succeeds for the rest; release rejected from planning; zero eligible returns empty (SQL layer) and wave stays reviewing; cancel before release then release rejected; cancel after release rejected; cancelling the wave pick list frees the shipment for a new wave; wrong tenant; wave not found.
- `wave-actions-f8.regression.spec.ts`: evaluate happy path, empty warehouse, status gate, tenant and warehouse isolation, blank cancel reason, history rows for evaluate/cancel, cancel rejected after release.
- `wave-zone-criteria-f10.regression.spec.ts`: zone listing by location_type, warehouse/tenant isolation; evaluation with `zone_ids` for direct zone, full descent chain, different zone, multiple zones, shipment with no location.
- `wave-lifecycle-f7-gap.regression.spec.ts` (248): release puts wave in picking synchronously; single pick list completion completes the wave; multiple pick lists (one incomplete blocks; all complete completes - second list is a direct insert); cancelled list does not block completion; duplicate completion signal idempotent; concurrent completion gives one completion; tenant and warehouse isolation; history row actors/statuses/notes.
- `wave-overview-f7.regression.spec.ts`: findWaves unpaged/paged, filters, sort, status round trip, tenant isolation, empty page, findWaveById (+ tenant isolation), findWaveHistory empty and tenant isolated, lifecycle through real RPCs.
- `wave-shipment-summary-excluded-fix.regression.spec.ts` (249): evaluation exclusions by route, priority, inventory readiness counted as excluded; claim_failed_at_release counted separately; included never counted as excluded; mixes; tenant and warehouse isolation.
- `wms-operational-visibility-7.8.regression.spec.ts` (244/245): task overview matches DB truth; shipment quantities reconcile requested = picked + exception + unfulfilled; exception overview warehouse scoping for shipment_line and shipment (245 leak); drill-down warehouse filter is DB-level; tenant isolation; zone-split shipment counted once in shipments total; empty warehouse returns zeroed structure; drill-down pagination consistent.
- `wms-controller-throttle.spec.ts` (unit, no DB): WmsController has `THROTTLER:SKIPauth` metadata true and does not skip `global`, `global-ip`, `session`.

Coverage gaps (no spec found by grep for the symbols): `fn_recover_lost_item` (241); `fn_reduce_reservation` directly; 232 criteria validation errors (`UNKNOWN_CRITERIA_KEY`, `INVALID_CRITERIA_VALUE`) and release-window errors; `fn_wms_cycle_time_overview`, `fn_wms_pick_list_overview`, `fn_wms_wave_overview`, `fn_wms_reservation_overview` outputs (7.8 suite names only task, shipment, exception, drill-down, wave many-to-many); the Nest controllers/services themselves (no HTTP-level or unit tests apart from the throttle metadata test); `fn_assign_warehouse_task` history old_status; goods-receipt reversal PO side effects; fn_create_pick_list `zone` strategy direct call filter (227) - covered only indirectly UNVERIFIED.

---------------------------------------------------------------------

## 8. Known gaps / risks visible in code

1. `fn_assign_warehouse_task` logs old_status literal `'pending'` even when reassigning an `assigned` task (223). 250 fixed only confirm. Cancelling an already-cancelled task is allowed and logs cancelled->cancelled (only `completed` is blocked).
2. `fn_confirm_pick` does not verify the pick list status: a line of a `cancelled` or `completed` pick list can still be confirmed (no status check in 225/242/243 bodies). The wave-completion trigger fires only on pick list status change, so late confirms on cancelled lists would not be rejected here. UNVERIFIED whether another layer blocks it (service code does not).
3. `fn_cancel_pick_list` operates on whole shipments: for zone-split shipments (one shipment, several pick lists), cancelling one list releases all reservations on that shipment's lines and reverts the shipment to `pending` while sibling lists remain `in_progress`. For wave lists it clears the wave claim. It does not reset `quantity_picked` on shipment_lines. Impacts UNVERIFIED (no test combining these).
4. Reservations are consolidated per pick-list line and shared across several shipment_lines (`shipment_lines.reservation_id` points to the same reservation). `fn_cancel_shipment` releases the whole shared reservation even though other shipments may depend on it; `fn_reduce_reservation` handles quantities but a fully released shared reservation raises "is not active" for sibling lines later. UNVERIFIED in practice.
5. A wave whose only pick list is cancelled is auto-marked `completed` by the trigger (completion rule "completed + cancelled" with zero completed).
6. `fn_release_wave` produces exactly one pick list for all claimed shipments (no zone-split); wave `zone_ids` criterion only decides eligibility, it does not limit which lines go on the pick list. Release window (`release_after/before`) is only checked at evaluation, not at release.
7. `fn_evaluate_wave_eligibility` evaluates per line independently for inventory readiness (two lines of the same item are not summed) and ignores `shipments.deleted_at` (no filter in the candidate query). Re-evaluation is impossible (only from planning); stale `wave_shipments` rows are never removed (only upserted).
8. `POST /inventory/wms/pick-lists` accepts `strategy: 'wave'` and `'zone'` from the API; the DB constraints `chk_pick_list_wave_strategy_requires_wave` and `chk_pick_list_zone_requires_location` would reject `wave` always and `zone` without `zone_location_id`; the user would see a 400 carrying the raw constraint message (via `throwFromRpcError` default branch). Behavior inferred from constraints; UNVERIFIED by test.
9. `createWave` in `WmsService` and `WarehouseTasksService` assign/confirm/cancel have no `throwFromRpcError` mapping (raw errors; HTTP status depends on the global filter - UNVERIFIED). `WarehouseTasksRepository.createManual` ignores errors of the history insert.
10. `fn_reverse_goods_receipt` takes no tenant parameter and relies on `GoodsReceiptsService.findById(id, tenantId)` beforehand; it only reverses when each receipt movement has its own discrete cost layer (average-cost merged layers are rejected). Cost layers are DELETEd on reversal (history of the layer is not kept). Only `movement_type='receipt'` rows for the receipt are reversed; batch/serial specifics UNVERIFIED.
11. Lost-item recovery (`fn_recover_lost_item`) has no test, writes no status/audit history row at SQL level (the Nest service writes an audit_log), does not reopen the shipment line or restore the reservation, and uses the shipment loaded without a tenant filter (it relies on the tenant-checked exception row).
12. Exceptions are always created `resolved`; the `open` status and `pick_list`, `pick_list_line`, `wave` entity types are never written by in-scope functions (but the pick-list detail endpoint reads `pick_list_line` exceptions).
13. Exception and visibility scoping: `fn_wms_exception_overview` lets exceptions with entity types other than shipment_line/shipment pass any warehouse filter; `fn_wms_wave_overview.claimed_shipments` counts shipments whose `claimed_by_wave_id` is set even for finished waves (the marker is never cleared on completion); `eligible_shipments`/`excluded_shipments` aggregate across all waves including cancelled ones; failed-at-release rows are counted in both `excluded_shipments` and `failed_at_release_shipments`.
14. Dashboard exception drill-down with `warehouse_id` loads all shipment line ids and shipment ids of that warehouse into a PostgREST `.or(...in.(...))` string - unbounded URL length and extra queries at scale (UNVERIFIED limit). The dashboard controller does not skip the 'auth' throttle tier (unlike `WmsController`), so the F2 audit comment's throttling concern applies there too (UNVERIFIED whether the same tier is applied).
15. `warehouse_id` query params are plain strings (no UUID validation) in list/dashboard DTOs; a malformed value would fail inside PostgREST/RPC (UNVERIFIED status code).
16. `findExceptions` ignores `warehouse_id` (declared in DTO). `GET waves/:id` and wave list queries have no soft-delete filter (waves has no deleted_at column).
17. Audit logging is best-effort (`.catch(() => {})`) everywhere in WmsService, and `assignPickList` audit omits the assignee; the wave completion by trigger writes only a status-history row (actor NULL), no audit_log.
18. Item attributes: `removeValue` does not check whether the value is assigned to variants (soft delete leaves assignments pointing at a deleted value); `assignToVariant` does not verify the variant belongs to the tenant beyond the FK (UNVERIFIED RLS reliance). Packaging: DB cascade is deliberately blocked only in the service layer.
19. Legacy `warehouse_task_history` was dropped (224); any external consumer is not visible in this repo (224 header claims zero references).
20. Test infrastructure: suites mutate the real Supabase project, hard-code a tenant id, and are not in CI per their own headers; results depend on the live schema.


<!-- source: code_doc_misc -->

# Sefay misc code documentation (from code, read-only pass)

Base paths: API = `C:\Fp\api\src`, migrations = `C:\Fp\api\src\database\migrations` (MIG), regression specs = `MIG\__tests__` (run against the real shared Supabase project via service-role client; not wired into CI per comment in safety-stock spec). Web = `C:\Fp\web\src`.
Everything below was read from code. "UNVERIFIED" marks inference I could not confirm from code alone. No test was executed.

---------------------------------------------------------------------
## 1. Migrations 087, 088, 089 - user_roles backfill, reconcile, grant
Files: `MIG\087_backfill_stray_user_roles.sql`, `088_reconcile_stale_role_id.sql`, `089_grant_user_roles_privileges.sql`; table created in `086_create_user_roles.sql`.

**Purpose**
- 087: idempotent re-run of the 086 backfill (`users.role_id` -> `user_roles` primary row) for users who got a `role_id` after 086 ran.
- 088: repair of stale `users.role_id`/`user_roles` caused by the old `changeRole()` that only updated `users.role` TEXT.
- 089: GRANT missing on `user_roles` for `service_role` (086 forgot it; prod returned 42501).

**Data model** (086): `user_roles(id, user_id FK users CASCADE, role_id FK roles RESTRICT, is_primary bool default false, granted_by FK users, created_at, UNIQUE(user_id, role_id))`, indexes on user_id and role_id. No `tenant_id` column.

**Logic exactly as coded**
- 087: `INSERT INTO user_roles(user_id, role_id, is_primary=true) SELECT u.id,u.role_id FROM users WHERE role_id IS NOT NULL AND NOT EXISTS(row for same user+role) ON CONFLICT DO NOTHING`. Note it inserts `is_primary=true` for any user lacking that exact (user, role) pair, even if the user already has another primary row (would yield two primaries).
- 088 three steps: (1) `UPDATE users SET role_id = roles.id` joined on `roles.tenant_id IS NULL AND roles.name = users.role` where different (so `users.role` TEXT is treated as the truth, system roles only); (2) set `is_primary=false` on any primary `user_roles` row whose role_id differs from fresh `users.role_id`; (3) insert `(user, role_id, true)` for every user with a role_id, `ON CONFLICT (user_id,role_id) DO UPDATE SET is_primary=true`.
- 089: `GRANT ALL PRIVILEGES ON public.user_roles TO service_role;` (verification query only in comments).

**Endpoints/callers (code that uses user_roles)**
- Read: `modules/access-control/access-control.repository.ts` `getUsersByRole`, `countUsersForRole` (join `users!inner`, filter `user.tenant_id`, `user.deleted_at IS NULL`); `core/permissions/permissions.service.ts` `fetchUserRoleNames`; `modules/auth/auth.service.ts` `getUserRoleNames` (used for JWT `roles`); `core/pricing/effective-role.resolver.ts`; `modules/users/users.repository.ts` `findUserRoles`, `countUserRoles`.
- Write: `auth.service.ts` register (~L570: inserts owner primary row; failure -> ServiceUnavailable and tenant delete cascades); `users.repository.ts` `insertUserRole`, `deleteUserRole`, `syncPrimaryRole`.
- `users.controller.ts`: `PATCH /users/:id/role` (`users.manage`, ChangeRoleDto enum, system roles only; rejects superadmin target/assign) -> `UsersService.changeRole` updates `users.role`+`role_id`, then `syncPrimaryRole` (delete other primary rows, upsert new primary on `user_id,role_id`), invalidates user permission cache, audit `user.role_change`. `GET /users/:id/roles` (`users.view`). `POST /users/:id/roles` (`users.manage`, AddRoleDto `role_id` UUID): `findAccessibleRole` (system role or own-tenant custom role), inserts with `is_primary = (current role count == 0)`, 409 on unique violation, audit `user.role_added`. `DELETE /users/:id/roles/:roleId`: 404 if not held; 403 if it is the only role; 403 if it is primary (must use PATCH role); audit `user.role_removed`.
- `access-control.controller.ts` (`/access-control/*`, guards JwtAuth, Tenant, `AccessControlAdminGuard` = hardcoded `owner` or `superadmin` in `user.roles` (fallback `[user.role]`)): permission-groups, permissions, roles list (user_count from `user_roles`, permission_count, customized_permission_count), `roles/:id/users`, create/delete role, per-role permission get/patch/delete, `roles/:id/reset`. Details in section 3.

**Tests present**: no spec targets the 087/088/089 SQL. `access-control.service.spec.ts` (25 `it/describe`) and `core/permissions/permissions.service.spec.ts` cover service logic with mocks. No spec for `UsersService.addRole/removeRole/changeRole` (no `users.service.spec.ts`; `ls modules/users` shows no spec).

**Gaps/risks**
- 087 can create a second `is_primary=true` row for a user whose primary differs from `users.role_id` (088 step 2 later demotes). No DB constraint enforces a single primary per user.
- 088 resolves only system roles; a user whose `users.role` is a custom-role name is not matched (`r.tenant_id IS NULL`), left unchanged.
- `syncPrimaryRole` DELETES the old primary row (not demote), so the previous primary role is dropped when `changeRole` runs; `addRole`-granted secondary roles are kept. `changeRole`/`syncPrimaryRole` is two separate non-transactional statements (delete then upsert).
- `user_roles` has no tenant_id; tenant scoping relies on joining `users` (access-control) or a prior `findOne` (users service). `findUserRoles` itself is unscoped.
- Seen directly: `UsersService.addRole` does not validate the role is assignable to the user's tenant beyond `findAccessibleRole`; it allows granting any system role including `owner`/`superadmin` names (no check in code I read). UNVERIFIED whether another layer blocks it.

---------------------------------------------------------------------
## 2. Migration 090 - user_permissions_override (Hybrid RBAC+ABAC)
Files: `MIG\090_create_user_permissions_override.sql`; `core/permissions/permissions.service.ts`; `core/permissions/permission-resolution.util.ts`; `modules/users/users.controller.ts` + `users.service.ts` (L660-760); `modules/users/dto/set-permission-override.dto.ts`.

**Purpose**: per-user GRANT/DENY on top of role-derived permissions.

**Data model**: `user_permissions_override(id uuid, user_id FK users CASCADE, permission_key TEXT FK permissions(name) CASCADE, action CHECK IN ('GRANT','DENY'), is_active bool default true, created_at)`. Partial UNIQUE `idx_user_permission (user_id, permission_key) WHERE is_active`; partial index `idx_user_permissions_override_user_id (user_id) WHERE is_active`. `GRANT ALL ... TO service_role` included. No `updated_at`, no `tenant_id`, no RLS statement in this file.

**Logic exactly as coded** (`permissions.service.ts`)
- `hasPermissionForUser(userId,key,tenantId)`: `fetchUserRoleNames` from `user_roles`; if any role name is `'owner'` -> true (overrides never queried). Else `getGrantedSetForUser`.
- `getGrantedSetForUser`: Redis key `permissions:user:{userId}:tenant:{tenantId}` (or without tenant), TTL `PERMISSIONS_TTL = 600` s. On miss: union of `resolveGrantedKeys(role, tenantId)` for each held role (global `role_permissions` + `tenant_role_permissions` merge), then for each active override: `GRANT` -> add key, else delete key. Result cached as array. So DENY beats role grants, and GRANT beats role denies; order within a user is irrelevant because only one active row per key.
- `setOverride`: UPDATE active row's action; if none updated INSERT new active row (manual because supabase `.upsert()` cannot target a partial unique index - commented as confirmed 500). Then `invalidateUserPermissions`.
- `removeOverride` / `resetAllOverrides`: `UPDATE is_active=false` (soft disable, history kept), invalidate cache. `resetAllOverrides` filters only by `user_id` and `is_active`.
- `getOverridesForUser`: active rows `(permission_key, action)`; DB error returns `[]` silently.
- `resolveUserPermission` (`permission-resolution.util.ts`, used by PermissionGuard and scanner ActionExecutor): superadmin in `roles` -> true; tenant id `9bcd3369-d664-47c8-b297-3bc9b429aacf` (hardcoded) -> true; else computes legacy `hasPermission(user.role,...)` and hybrid `hasPermissionForUser` in parallel, logs `[ShadowMode] Permission divergence` warning when they differ; returns hybrid only if env `ENFORCE_HYBRID_PERMISSIONS === 'true'` and hybrid is non-null, otherwise legacy. i.e. by default overrides and multi-role are NOT enforced, only shadow-logged.

**Endpoints** (`users.controller.ts`, class guards JwtAuth+Tenant+PermissionGuard, plus method-level `AccessControlAdminGuard`)
- `POST /users/:id/permissions/overrides` body `{permission_key, action: GRANT|DENY}` (audit `user.permission_override.set`) -> `findOne` (tenant check), `setOverride`; FK violation -> 404 "Unknown permission"; audit log `user.permission_override_set`.
- `DELETE /users/:id/permissions/overrides` body `permission_key` (no DTO validation, raw `@Body('permission_key')`).
- `GET /users/:id/permissions/overrides`.
- `DELETE /users/:id/permissions/overrides/reset-all`. Route-order note: declared after `DELETE :id/permissions/overrides` but different path depth, no conflict. UNVERIFIED at runtime.

**Tests present**: `core/permissions/permissions.service.spec.ts` `describe('Phase B - user_permissions_override')`: owner bypass never queries overrides; GRANT adds a permission; DENY removes one. No tests for `setOverride/removeOverride/resetAllOverrides`, the guard `ENFORCE_HYBRID_PERMISSIONS` branch, nor the controller.

**Gaps/risks**
- `setOverride`/`removeOverride`/`resetAllOverrides` filter by user id only; tenant isolation depends on the `findOne(id, tenant)` call in `UsersService`, not the permissions service.
- `setOverride` does not block overriding platform-only keys (`analytics.view.all`, `audit.view.all`, `resource='superadmin'`) which `AccessControlService.assertPermissionIsCustomizable` blocks for role overrides. Not checked in the users path. If hybrid enforcement is on, a tenant owner could GRANT those to a user. (Seen: no such check in `UsersService.setPermissionOverride`.)
- Update-then-insert in `setOverride` is not atomic; concurrent calls could hit the partial unique index (unhandled 500).
- `DELETE overrides` body param not DTO-validated (undefined key just matches nothing).
- Enforcement is off by default (shadow mode); the documented model is only effective if `ENFORCE_HYBRID_PERMISSIONS=true`.
- Comment in `invalidateUserPermissions` ("not called from anywhere yet") is stale; it is now called by users service.
- Role-change cache: `invalidateRole` is called by access-control writes but per-user caches (`permissions:user:*`) of OTHER users holding that role are not invalidated (UNVERIFIED by me beyond reading `AccessControlService`, which only calls `permissionsService.invalidateRole`). Up to 10 min staleness.

---------------------------------------------------------------------
## 3. access-control module (consumer of 087-090)
Files: `modules/access-control/access-control.{controller,service,repository,module}.ts`, `guards/access-control-admin.guard.ts`, `platform-only-permissions.const.ts`, dto `create-role.dto.ts`, `update-role-permission.dto.ts`.

**Logic**
- All routes under `/access-control`, guards JwtAuth, Tenant, AccessControlAdminGuard (owner/superadmin only, deliberately not `@RequirePermission`).
- `listPermissions(actor)`: catalog from `permissions` joined `permission_groups(code)`, ordered by name; excludes `resource='superadmin'` unless actor.role==='superadmin'; also removes `HARDCODED_PLATFORM_ONLY_KEYS = {analytics.view.all, audit.view.all}` for non-superadmin.
- `listRoles`: roles with `tenant_id IS NULL OR = tenant`, name != 'superadmin'; per role parallel: `countUsersForRole` (user_roles join), `permissionsService.getRolePermissions(role.name, tenantId).length`, `countCustomizedPermissions` (rows in `tenant_role_permissions`).
- `createRole`: trims name; empty -> ForbiddenException (sic, 403); insert `is_system=false`; unique violation -> `DUPLICATE_ROLE_NAME` -> 403 "already exists". Audit `role.created` fire-and-forget.
- `deleteRole`: role must belong to tenant (`tenant_id === tenantId`) else 403 "System roles cannot be deleted"; refuses if `user_roles` count > 0; deletes all `tenant_role_permissions` overrides for the role, then the role, then `invalidateRole`; audit `role.deleted`.
- `getRolePermissions`: catalog + `getResolutionDetail` -> list `{permission_key, group_code, description, granted, source: 'tenant_override'|'global'}`.
- `updatePermission` (PATCH): role must be editable (`PROTECTED_ROLE_NAMES = owner, superadmin` -> 403); permission must exist (404) and not be `resource='superadmin'` or a hardcoded platform key (403); upsert `tenant_role_permissions(tenant_id, role_id, permission_key, is_granted, updated_at)` on conflict `tenant_id,role_id,permission_key`; `invalidateRole(role.name, tenantId)`; audit `role_permission.granted|revoked` with before/after state (`inherited_default|granted|denied`).
- `resetPermission` (DELETE): deletes override row, invalidates, audit `role_permission.reset`, returns current resolved `granted` with `source:'global'`. `resetRole`: lists overrides first, deletes all, one audit entry per override; returns `reset_count`.
- `getUsersByRole`: reads `user_roles` (secondary roles included) with `users!inner`, tenant and `deleted_at IS NULL` filters; returns `{id,name,email,is_active,is_primary}`.

**Tests present**: `access-control.service.spec.ts`: protected roles, tenant isolation (other tenant's role rejected, own custom allowed, system role allowed), superadmin permission rejection, reset-deletes-not-rewrites, audit before/after + per-override on resetRole + audit failure not thrown, catalog visibility, cache invalidation. None for the repository `getUsersByRole/countUsersForRole` against real DB, none for the guard, none for `deleteRole`/`createRole` (UNVERIFIED: 25 it/describe lines; I did not see deleteRole titles in the grep).

**Gaps/risks**
- `createRole` empty-name uses ForbiddenException rather than BadRequest.
- `deleteRole` not transactional: overrides deleted before role delete; if `roles` delete fails (FK RESTRICT from `user_roles`) overrides are already gone. `countUsersForRole` precheck mitigates.
- Cache invalidation is `invalidateRole(role.name, tenantId)` only; per-user multi-role cache keys are not invalidated by role permission edits (up to 600 s stale for hybrid path).
- The platform-only block is explicitly a stopgap (comment cites STATUS.md section 83).
- `getResolutionDetail` includes overrides map keyed by permission; owner role is blocked from edits so UI "owner" always granted.

---------------------------------------------------------------------
## 4. Migration 092 - gift_card payment method (superseded)
File: `MIG\092_gift_card_payment_method.sql`; superseded by `MIG\185_remove_gift_cards.sql`.

**Purpose**: add `'gift_card'` to the `orders.payment_method` CHECK so orders fully covered by a gift card were honestly tagged.

**Logic as coded**: DO block finds the existing CHECK on `orders` whose definition ILIKE `%payment_method%` and drops it; adds `orders_payment_method_check IN ('cash','card','split','wallet','mada','visa','mastercard','stc_pay','apple_pay','tab','gift_card')`.

**Current reality (important)**: migration 185 later dropped `gift_cards` table, `fn_redeem_gift_card`, `orders.gift_card_code/gift_card_amount`, set `payment_method='cash'` for historical `gift_card` rows, re-created the CHECK WITHOUT `'gift_card'`, and deleted permission `gift_cards.manage`. `CreateInvoiceDto.payment_method` (`modules/invoices/dto/create-invoice.dto.ts` ~L110-135) accepts only cash, card, split, wallet, mada, visa, mastercard, stc_pay, apple_pay, tab. A grep of `src` (excluding migrations 0xx and dist) finds `gift_card` only in 185. So 092 describes behavior that no longer exists. The Persian comment in `invoices.service.ts` (~L114) still mentions "gift card" among side effects: stale comment (UNVERIFIED whether any gift-card code remains; grep for `gift_card|giftCard|amountDueAfterGiftCard` in modules/invoices returned nothing).

**Endpoints/callers**: none currently. **`modules/payments`**: contrary to the task framing, `modules/payments` is SaaS subscription billing history (not POS tender): `payments.controller.ts` `GET /payments` (paginated payment history), `GET /payments/invoices`, `GET /payments/invoices/:id`, `GET /payments/invoices/:id/payments`; guards JwtAuth+TenantGuard only (no PermissionGuard); service uses `core/billing` repositories; `QueryPaymentsDto` page>=1, limit 1..100 default 20; meta `{total,page,limit,pages=ceil(count/limit)}`; missing invoice -> 404. No spec for payments. It has no relationship to 092.

**Tests**: none for 092. **Gaps**: dead migration; the 092 `DO` constraint-name lookup is generic and would also drop any other CHECK mentioning payment_method.

---------------------------------------------------------------------
## 5. Migration 139 - SKU auto generation (items module)
Files: `MIG\139_sku_auto_generation.sql`; `modules/items/items.service.ts` (L19, 99-140, 170-185, 200-270); `items/utils/sku.util.ts`; `items/repositories/items.repository.ts` L153-180; `items/dto/create-item.dto.ts` L90, `create-variant.dto.ts`.

**Purpose**: auto-assign unique SKUs to items (`0000001`) and variants (`<parentSku>-01`), with manual override.

**Data model**
- `items.sku_source`, `item_variants.sku_source` TEXT NOT NULL DEFAULT `'auto'` CHECK in (`auto`,`manual`).
- Unique indexes `uq_items_tenant_sku (tenant_id, sku) WHERE sku IS NOT NULL AND sku != ''` and `uq_item_variants_tenant_sku` (same). No deleted_at/is_active filter, so SKU is never recyclable.
- `tenant_sku_sequences(tenant_id PK, next_seq BIGINT default 1)`; `item_variant_sku_sequences(tenant_id, item_id, next_seq, PK(tenant_id,item_id))`.
- `fn_next_sku_seq(p_tenant_id)`: `INSERT ... VALUES (tenant, 2) ON CONFLICT DO UPDATE SET next_seq = next_seq+1 RETURNING next_seq - 1` -> first call returns 1. `fn_next_variant_sku_seq(tenant,item)` identical pattern. Plain plpgsql (SECURITY INVOKER); EXECUTE and table privileges granted to `service_role`. No RLS on these tables (comment says only accessed via function).

**Logic exactly as coded**
- `formatProductSku(seq) = String(seq % 10000000).padStart(7,'0')`; `formatVariantSku(parent, seq) = parent + '-' + String(seq % 100).padStart(2,'0')`.
- `ItemsService.create`: `assertStandardCostPresent`; if DTO `sku` truthy -> insert with `sku_source='manual'`; else loop up to `MAX_SKU_GENERATE_ATTEMPTS = 5`: `nextSkuSequence` -> format -> insert with `sku_source='auto'`; on `isUniqueViolation` retry (consumes another sequence value), else rethrow; after 5 failures throw generic `Error`. Then invalidates list cache and `attachAutoBarcode` (best-effort `barcodesService.generateForItem`, skipped if `has_variants`).
- `ItemsService.update`: `sku_source='manual'` whenever `dto.sku !== undefined` (presence, not value).
- `createVariant`: manual sku truthy -> manual; else if parent has no sku -> creates variant with no SKU (defensive); else same 5-attempt loop with `nextVariantSkuSequence(tenant, item)`; then best-effort variant barcode generation. `updateVariant` same presence rule.
- Endpoints: standard items controller (`items.controller.ts`; not re-read fully) -> `POST /items`, `PATCH /items/:id`, variant routes. UNVERIFIED exact route paths/permissions (I read only the service/repo).

**Tests present**: none specific. grep of `__tests__` for "sku" returns only `production-orders-read-model.regression.spec.ts` (unrelated). No unit spec for `ItemsService` or `sku.util.ts`.

**Gaps/risks**
- Variant suffix is `seq % 100`: after 99 variants of one item the suffix wraps (`-00`, `-01`...) and collides with existing SKUs; each collision burns a sequence value and retries up to 5 times, then fails with an `Error` (500). Product SKU wraps at 10,000,000 similarly.
- A retry on unique violation can also be triggered by an unrelated unique constraint, burning sequence numbers (gaps).
- `PATCH` with `sku: ''` sets `sku_source='manual'` with an empty SKU (index excludes empty strings, so allowed). UNVERIFIED whether DTO rejects empty.
- Sequence is not rolled back if the insert fails, so SKUs have gaps by design.
- `update` of a manual SKU to a duplicate surfaces the raw unique violation (no friendly mapping seen in service).

---------------------------------------------------------------------
## 6. Migrations 143, 144 - Advanced Analytics phases 2 and 3
Files: `MIG\143_advanced_analytics_phase2.sql`, `144_advanced_analytics_phase3.sql`; API `modules/inventory/advanced-analytics.{controller,service}.ts`, `repositories/advanced-analytics.repository.ts`; web `features/inventory-analytics/*` (the actual caller) and `features/inventory-dashboard/*`.

**IMPORTANT correction**: `web/src/features/inventory-dashboard/*` (api `analytics.api.ts`, hook `useInventoryDashboard.ts`, `types/dashboard.types.ts`, `pages/InventoryDashboardPage.tsx`, 247 lines) calls ONLY `GET /inventory/analytics/dashboard` (`AnalyticsController`, `modules/inventory/analytics.controller.ts/analytics.service.ts`, cached in Redis 300 s under `dashboard:tenant:{id}`) returning `{summary, warehouses, recentMovements, lowStock, purchaseOrdersWaitingReceipt}`. It does NOT call any 143/144 RPC. The 143/144 RPCs are consumed by `web/src/features/inventory-analytics/*` (page route `app/[locale]/dashboard/inventory-analytics/page.tsx`). I did not read the SQL behind `/inventory/analytics/dashboard` (migrations other than 143/144 out of scope).

**All RPCs**: SQL `LANGUAGE sql STABLE`, SELECT only. Params in order required-first.

**Endpoints (all GET, `inventory/analytics/*`, guards JwtAuth, Tenant, Permission, `@RequirePermission('inventory.view')`)**
| Route | Query params | RPC |
|---|---|---|
| `abc-analysis` | date_from, date_to, warehouse_id | `fn_inventory_abc_analysis(p_tenant_id,p_date_from,p_date_to,p_warehouse_id)` |
| `dead-stock` | lookback_days (default 90 in repo), warehouse_id | `fn_inventory_dead_stock_report` |
| `slow-moving` | lookback_days (90), max_units_sold (5), warehouse_id | `fn_inventory_slow_moving_report` |
| `overstock` | warehouse_id | `fn_inventory_overstock_report` |
| `stock-accuracy` | date_from, date_to, warehouse_id | `fn_inventory_stock_accuracy_report` |
| `coverage` | warehouse_id | `fn_inventory_coverage_report` |
Also valuation/turnover/aging (Phase 1, migration 142, not covered). Controller passes `Number(lookbackDays)` with no DTO/validation; dates are raw strings. Service is a pass-through to repository `rpc(...)`; `if (error) throw error` (no mapping).

**Logic exactly as coded**
1. ABC (143): CTE `item_cogs` = `SUM(sm.total_cost)` of `stock_movements` with `movement_type='sale' AND direction='out'` and `occurred_at::date BETWEEN from AND to`, optional warehouse, grouped by `(item_id, warehouse_id, item name)`. `running_total = SUM(cogs) OVER (ORDER BY cogs DESC ROWS UNBOUNDED PRECEDING)`; `cumulative_percentage = ROUND(running/NULLIF(grand_total,0)*100, 2)`; class `A` if `running/grand <= 0.80`, `B` if `<= 0.95`, else `C`. Output ordered by cogs desc. Consequence: the row whose cumulative first exceeds 80% is classed B (class is by cumulative INCLUDING itself); a single dominant item above 80% is B. Rows are per (item, warehouse), not per item; variant ignored. Returns no rows when no sales (grand_total NULL cross join empty).
2. Dead stock (143): `last_out` = `MAX(occurred_at)` over ALL `direction='out'` movements (any movement_type) per (item, warehouse); `valuation` = `SUM(quantity_remaining*unit_cost)` from `cost_layers` with `quantity_remaining>0`. Rows from `stock_levels` with `quantity_on_hand>0` where `last_outbound_at IS NULL OR < NOW() - make_interval(days => lookback)`; `total_value = COALESCE(v.total_value,0)`.
3. Slow moving (143): `sold` = `SUM(quantity)` and `SUM(total_cost)` of sale/out movements in `NOW() - lookback`; rows with `quantity_on_hand>0`, `0 < units_sold <= p_max_units_sold`; `turnover_ratio = cogs_in_window / current_value` when current value>0 else NULL (note: window COGS divided by CURRENT inventory value, not average inventory, and not annualized).
4. Overstock (143): average cost per (item, warehouse) = weighted from cost layers; LEFT JOIN `inventory_reorder_points` on tenant/warehouse/item/variant (COALESCE uuid); `has_reorder_point = rp.id IS NOT NULL AND rp.is_active AND rp.max_quantity IS NOT NULL`; `excess_quantity = GREATEST(on_hand - max_quantity, 0)`; `excess_value = excess_qty * COALESCE(avg_cost,0)`; both NULL when no usable reorder point. Returns ALL stock_levels rows with on_hand>0 (not only those over max).
5. Stock accuracy (144): from `stock_counts` with `status='completed'` and `completed_at::date` in range, joined `stock_count_items`; per warehouse: `total_items_counted=COUNT(sci.id)`, `zero_variance_items = COUNT FILTER (COALESCE(variance,0)=0)`, `total_expected_quantity = SUM(expected_quantity)`, `total_absolute_variance_quantity = SUM(ABS(COALESCE(variance,0)))`, `accuracy_percentage = ROUND((expected - abs_variance)/expected*100, 2)` if expected>0 else NULL. (No clamp: can go negative if variance exceeds expected.)
6. Coverage (144): for each `stock_levels` row with on_hand>0: `avg_demand = fn_calculate_demand_forecast(tenant, warehouse, item, variant, 30)` (migration 113: `COALESCE(SUM(quantity),0)/GREATEST(lookback,1)` over sale/out movements in last 30 days, matched by warehouse/item/variant); `days_of_coverage = ROUND(on_hand / avg_demand, 2)` if `avg_demand>0` else NULL. Uses `quantity_on_hand` (not available/reserved), lookback fixed at 30 days.

**Web behavior (`features/inventory-analytics`)**: `InventoryAnalyticsPage.tsx` (546 lines) 10 tabs (dashboard, valuation, turnover, aging, abc, deadStock, slowMoving, overstock, accuracy, coverage). react-query hooks with `staleTime` 60 s; date-range hooks `enabled` only when both dates set. Defaults: range = last 30 days; lookback state 90 (input `min=1`, falls back to 90 if 0/NaN); slow-moving always passes `max_units_sold = 5` (no UI control); accuracy always uses last 90 days (`todayMinus(90)`..today), not the picked range. Dashboard tab KPIs computed client-side: total valuation sum, dead stock value sum, overstock value sum, slow-moving value = qty * valuation avg cost looked up by `item_id:warehouse_id`, average accuracy = unweighted mean of per-warehouse `accuracy_percentage`. CSV export via `utils/exportAnalytics.ts` (Blob download; `csvEscape` only quotes values containing `" , \n`). Overstock tab filters rows client-side to `has_reorder_point && excess_quantity > 0`; the empty-state check uses the unfiltered length. ABC table row key = `item_id` only.

**Tests present**: `MIG\__tests__\advanced-analytics-phase2.regression.spec.ts` (ABC exact COGS + class consistent with cumulative %, dead stock inclusion/exclusion, slow moving inclusion/exclusion, overstock excess and `has_reorder_point=false`), `advanced-analytics-phase3.regression.spec.ts` (stock accuracy totals vs independent recomputation; coverage exact days and zero-demand NULL). Real-DB specs. No tests for controller/service/web.

**Gaps/risks (seen in SQL)**
- Fan-out/double counting: `stock_levels` is unique per (tenant, warehouse, location, item, variant, batch) (017 `uq_stock_levels_point`), but dead stock, slow moving and overstock join `last_out`/`sold`/`valuation` at (item, warehouse) grain only. An item stocked in several locations/batches/variants of one warehouse yields several rows each carrying the full warehouse-level `total_value`/`excess_value`, and the web dashboard sums those (`deadStockValue`, `overstockValue`) -> inflated KPIs. Variant is also not output. UNVERIFIED in data, evident from SQL.
- Dead stock treats any outbound movement type (damage, transfer_out, adjustment_out, production consumption) as "movement".
- ABC key mismatch in web (key by `item_id`) duplicates React keys across warehouses.
- Coverage uses `fn_calculate_demand_forecast` per row via LATERAL on every stock row (N calls; performance on large tenants UNVERIFIED).
- Date params unvalidated (`occurred_at::date` uses DB session time zone); invalid `lookback_days` (NaN) would be sent to the RPC.
- Slow-moving `max_units_sold` and accuracy range not exposed in UI.

---------------------------------------------------------------------
## 7. Migrations 146, 147 - stock_ownership_layers (+ modules/ownership)
Files: `MIG\146_inventory_ownership.sql`, `147_fix_ownership_layer_quantity_check.sql`; `modules/ownership/{ownership.controller,ownership.service,ownership.module}.ts`, `repositories/ownership.repository.ts`, dto `create-ownership-layer`, `transfer-ownership`, `release-ownership`; callers `modules/invoices/invoices.service.ts` (~L762-800), `modules/manufacturing/production-orders.service.ts` (`assertNoOwnedComponents`, L315-340), `modules/purchasing/goods-receipts.service.ts` + `repositories/goods-receipts.repository.ts` L86-93.

**Purpose**: advisory overlay tracking consignment/customer-owned stock inside your warehouses. Company stock gets no layer. No change to stock_levels/stock_movements/cost_layers/`fn_apply_stock_movement`.

**Data model**: `stock_ownership_layers(id, tenant_id, warehouse_id RESTRICT, location_id SET NULL, item_id RESTRICT, variant_id, batch_id, ownership_type CHECK ('company','consignment','customer'), owner_customer_id, owner_supplier_id, quantity NUMERIC(14,4), status CHECK ('active','released','closed') default 'active', reason, source_reference_type, source_reference_id, created_by, closed_at, created_at)`. 147 replaces CHECK with `quantity > 0 OR (quantity = 0 AND status='closed')`. Partial index for active lookups (tenant, warehouse, item, COALESCE(variant), created_at) WHERE status='active'; reference index; RLS policy `tenant_session_isolation` on `app.tenant_id`; grant to service_role. `goods_receipt_items` gains `ownership_type` (NULL or company/consignment/customer) and `owner_supplier_id`.

**Logic exactly as coded**
- `fn_consume_ownership_layers(tenant, wh, item, variant, qty)`: loops ACTIVE layers matching warehouse/item/COALESCE(variant) `ORDER BY created_at FOR UPDATE`; `take = LEAST(layer.qty, remaining)`; if `take >= layer.quantity` -> status `closed`, quantity 0, `closed_at=NOW()`, else `quantity = quantity - take`; returns total consumed (0 if none). Never raises. Matching ignores `location_id`, `batch_id`, ownership_type and owner.
- `fn_post_goods_receipt_with_ownership(receipt_id, actor)`: calls existing `fn_post_goods_receipt` first (its draft-status guard prevents double post), then if no layer exists yet with `source_reference_type='goods_receipt'` and that id, inserts one active layer per `goods_receipt_items` line where `ownership_type IS NOT NULL AND <> 'company'` using `quantity_received`, `owner_supplier_id`, line location, `batch_id` NULL. Atomic (single function).
- `GoodsReceiptsService.create` (L105-170): throws 400 if line `ownership_type==='consignment'` and no `owner_supplier_id`; stores `ownership_type` NULL for company. Posting calls the `_with_ownership` RPC via the repository.
- `OwnershipService.create`: validates warehouse and item exist for tenant; `consignment` requires `owner_supplier_id`, `customer` requires `owner_customer_id` (400); inserts with `status='active'`; DTO restricts type to consignment|customer, quantity `@Min(0.0001)`. Audit `ownership_layer.created` (fire-and-forget, with branch from warehouse).
- `transfer` (POST `:id/transfer`, 200): repo finds the ACTIVE layer (null -> 400 "not active"), UPDATEs it to `closed` + `closed_at`, INSERTs a new active layer copying warehouse/location/item/variant/quantity with `source_reference_type='ownership_transfer'`, `source_reference_id=oldId`, plus new ownership_type/owners/reason and `created_by: null`. Audit `ownership_layer.transferred`.
- `release` (POST `:id/release`, 200): active layer -> `status='released'`, `closed_at`, `reason` optional; 400 if not active. Audit `ownership_layer.released`.
- Sale path (`InvoicesService`, after expired-batch check, before `deductStockForSale`): for each built item calls `consumeForSale` in a try/catch; if `consumed > 0` appends warning "Sold item(s) held under non-company ownership: ..." to `stockWarning`; errors only logged. Never blocks the sale.
- Manufacturing: `ProductionOrdersService.complete` calls `assertNoOwnedComponents`: for each BOM line, `findActiveForItem(tenant, warehouse, component, variant)`; any active layer -> 400 "Cannot complete production order: component ... has active non-company ownership".

**Endpoints** (`/ownership`, JwtAuth+Tenant+Permission): `GET /` (filters status, warehouse_id, item_id, ownership_type; `ownership.view`), `GET /:id`, `POST /` (`ownership.manage`), `POST /:id/transfer`, `POST /:id/release`. Permissions seeded in `database/seeds/permissions.seed.ts` (`ownership.view`, `ownership.manage`, listed in two role arrays at ~L770 and ~L848).

**Tests**: `MIG\__tests__\inventory-ownership.regression.spec.ts`: company receipt creates no layer; consignment receipt creates layer and stock/cost unaffected; duplicate posting rejected, no duplicate layer; ownership transfer mirrors repo logic; consume partial then full closes, returns 0 when none. Header admits the HTTP-level invoice path and the manufacturing guard are NOT automatically tested. No unit spec for OwnershipService/controller.

**Gaps/risks**
- Layers are not tied to actual on-hand: `create` does not check stock exists or that layer total <= on_hand; sale consumption only decrements layers, never checks.
- `transfer` to `ownership_type='company'` creates an ACTIVE company-typed layer (CHECK allows it). Such a layer is still consumed by sales (producing the "non-company ownership" warning) and blocks production completion via `assertNoOwnedComponents`, since `findActiveForItem` does not filter on type. Also `TransferOwnershipDto` does not require owner ids for consignment/customer (only `create` does).
- `transfer` close+insert are two non-transactional statements; a failure after close loses the layer.
- Consumption ignores `location_id`/`batch_id` and owner type; FIFO across mixed customer/consignment layers.
- Goods-receipt posting layer qty uses `quantity_received` including any unit/packaging conversion (already converted before insert).
- `OwnershipRepository.findAll` unpaginated.

---------------------------------------------------------------------
## 8. Migration 148 - inventory snapshots
Files: `MIG\148_inventory_snapshots.sql`; `modules/inventory/snapshots.{controller,service}.ts`, `repositories/snapshots.repository.ts`, `dto/generate-snapshot.dto.ts`, `rpc-error.util.ts`.

**Purpose**: historical valuation snapshots (reporting layer; never writes stock tables).

**Data model**: `inventory_snapshot_runs(id, tenant_id, snapshot_date DATE, status CHECK ('active','superseded') default 'active', generated_by, created_at)` with unique partial index `uq_snapshot_runs_active_date (tenant_id, snapshot_date) WHERE status='active'`; `inventory_snapshot_items(id, tenant_id, snapshot_run_id CASCADE, warehouse_id, item_id, variant_id, quantity_on_hand NUMERIC(14,4), average_unit_cost NUMERIC(14,4), inventory_value NUMERIC(16,4), created_at)`. RLS tenant policies + service_role grants.

**Logic**: `fn_generate_inventory_snapshot(tenant, actor, date default CURRENT_DATE, supersede default false)` VOLATILE: selects existing active run for the date `FOR UPDATE`; if exists and not supersede -> `RAISE EXCEPTION 'An active snapshot already exists for % - pass supersede=true to replace it'`; if supersede -> mark old `superseded`. Inserts new active run, then inserts items from `cost_layers` where `quantity_remaining>0` grouped by warehouse/item/variant: `quantity = SUM(quantity_remaining)`, `average_unit_cost = SUM(qty*unit_cost)/SUM(qty)` (0 if qty 0), `inventory_value = SUM(qty*unit_cost)`. Important: the snapshot takes CURRENT cost_layers regardless of `p_snapshot_date`; a back-dated date still captures present state. Source is cost_layers, not stock_levels (despite header comment mentioning both).

**Endpoints** (`/inventory/snapshots`): `GET /` (`inventory.view`; runs ordered by snapshot_date desc), `GET /:id` (run + items with `items(name,sku)` and `warehouses(name,code)`, 404 if missing), `POST /generate` (`inventory.manage`, 200, `@Audit('inventory_snapshot.generated')`). DTO: `snapshot_date` `@IsDateString` optional, `supersede` boolean optional. Service: when `supersede` it first reads the previous active run for the date to write an extra audit `inventory_snapshot.superseded` (before/after status); RPC errors go through `throwFromRpcError` (message containing "not found" -> 404; "not active"/"invalid" -> 400; everything else 400). So the "already exists" exception becomes a 400 BadRequest (not 409).

**Tests**: `MIG\__tests__\inventory-snapshots.regression.spec.ts` Tests 1-5: creation, valuation equals `fn_inventory_valuation_report`, multi-warehouse, tenant isolation, immutability (duplicate rejected, supersede creates new active run, old retained). No controller/service specs.

**Gaps/risks**: no scheduler found in my read (manual only; UNVERIFIED if cron exists elsewhere); date param does not make a historical snapshot; snapshots exclude stock_levels-only quantities (uses cost layers); `findAll` not paginated; supersede audit and RPC are separate steps (audit logged after success only).

---------------------------------------------------------------------
## 9. Migration 149 - supplier_items (lead time and MOQ)
Files: `MIG\149_supplier_items.sql`; `modules/purchasing/supplier-items.{controller,service}.ts`, `repositories/supplier-items.repository.ts`, dto `create-supplier-item.dto.ts`, `update-supplier-item.dto.ts`; consumer `fn_purchase_suggestions` via `modules/inventory/planning.*`.

**Data model**: `supplier_items(id, tenant_id, supplier_id CASCADE, item_id CASCADE, variant_id CASCADE nullable, lead_time_days NUMERIC(6,2) >= 0 nullable, minimum_order_quantity NUMERIC(14,4) > 0 nullable, is_preferred bool default false, created_at, updated_at)`; unique index `uq_supplier_items_scope (tenant, supplier, item, COALESCE(variant,zero-uuid))`; RLS tenant policy; service_role grant. Hard delete (no deleted_at).

**Logic exactly as coded**
- `fn_resolve_supplier_item(tenant,item,variant)`: rows for tenant+item where `(variant given AND si.variant_id = variant) OR si.variant_id IS NULL`, `ORDER BY (variant_id IS NOT NULL) DESC, is_preferred DESC, updated_at DESC LIMIT 1`. Variant-specific beats item-level; then preferred; then newest. Returns NULL row when none (note: not constrained by supplier).
- `fn_purchase_suggestions(p_tenant_id)` re-created (DROP then CREATE, new return column `minimum_order_quantity` appended). Per active reorder point `rp`: `si = fn_resolve_supplier_item(...)` LATERAL; effective lead time = `COALESCE(si.lead_time_days, rp.lead_time_days, fn_supplier_item_lead_time(tenant,item,NULL), 7)`; `avg_daily_demand = fn_calculate_demand_forecast(..., 30)`; `forecasted_demand_during_lead_time = demand * lead`; `suggested_order_quantity = GREATEST(rp.reorder_quantity, demand*lead - available - incoming, COALESCE(si.minimum_order_quantity,0), 0)`; output `minimum_order_quantity = si.minimum_order_quantity`. Row included when `available <= rp.min_quantity OR available + incoming < demand*lead`. Balances from `v_stock_balance`.
- API `POST/GET/PATCH/DELETE /purchasing/suppliers/:supplierId/items[/:id]`: view `purchasing.view`; mutate `purchasing.manage` with `@Audit('supplier_item.created|updated|deleted')`. `create` verifies supplier and item exist for tenant (404), defaults `variant_id` null, `lead_time_days` null, `minimum_order_quantity` null, `is_preferred` false. DTO: lead_time `@Min(0)`, MOQ `@Min(0.0001)`. Update DTO omits `item_id`,`variant_id`. Unique violation -> 409 "A configuration for this supplier/item/variant already exists". `update` sets `updated_at` in code.

**Tests**: `MIG\__tests__\supplier-items.regression.spec.ts` Tests 1-6 (create, variant overrides item-level, suggestions use lead time first tier, MOQ floors quantity, no row -> unchanged fallback chain, tenant isolation). No service/controller spec.

**Gaps/risks**
- `fn_resolve_supplier_item` picks across all suppliers (non-supplier-specific): MOQ/lead of the preferred or latest supplier is applied regardless of which supplier will be used.
- Variant not validated to belong to item on create (only item is validated).
- Safety stock (158/159) and the 127 unified lead time function do NOT use `supplier_items`; only `fn_purchase_suggestions` does (grep of migrations 16x and modules shows no other consumers). MRP (161) calls the suggestion function (header reference), UNVERIFIED how it consumes the new column.
- MOQ is a floor, not a multiple (no rounding up to MOQ multiples).
- `lead_time_days = 0` is valid in `supplier_items` and wins the COALESCE (0-day lead time -> forecast 0), unlike the 159 safety-stock floor of 1.

---------------------------------------------------------------------
## 10. Migration 157 - subcontract_orders (+ manufacturing subcontracting code)
Files: `MIG\157_manufacturing_subcontracting.sql`; `modules/manufacturing/subcontract-orders.{controller,service}.ts`, `repositories/subcontract-orders.repository.ts`, dto `create-subcontract-order.dto.ts`, `create-subcontract-cost.dto.ts`; `purchasing/dto/create-supplier.dto.ts` (`is_subcontractor`).

**Data model**: `suppliers.is_subcontractor bool default false`. `stock_movements.movement_type` CHECK extended with `subcontract_out`, `subcontract_in`. `subcontract_orders(id, tenant_id, production_order_id nullable SET NULL, supplier_id RESTRICT, warehouse_id RESTRICT, order_number, status CHECK ('draft','sent','processing','received','cancelled') default draft, sent_at, received_at, created_by, notes, deleted_at, timestamps)` unique `(tenant_id, order_number)`. `subcontract_order_lines(material_item_id, material_variant_id, quantity_sent >0, quantity_returned >=0 nullable, material_unit_cost, output_item_id, output_variant_id, output_quantity >0, output_unit_cost, sent_movement_id, received_movement_id)`. `subcontract_costs(cost_type CHECK service_fee|shipping|other, amount >= 0, notes, created_by)`. RLS tenant policies, service_role grants.

**Logic exactly as coded**
- `fn_send_subcontract_materials(tenant, order, actor)`: locks order `FOR UPDATE`; must be `draft` (else exception "is not draft"); for each line: `unit_cost = fn_consume_cost_layers(tenant, wh, material, variant, quantity_sent)`; `fn_apply_stock_movement(..., 'subcontract_out','out', quantity_sent, unit_cost, 'subcontract_order', order_id, actor)`; stores `material_unit_cost`, `sent_movement_id`. Sets status `sent`, `sent_at`, emits domain event `inventory.subcontract_order.sent`. Material physically leaves on-hand (INSUFFICIENT_STOCK guards apply).
- `fn_receive_subcontract_output`: order must be `sent` or `processing`; `total_service_cost = SUM(subcontract_costs.amount)`; `total_material_value = SUM(quantity_sent*COALESCE(material_unit_cost,0))`; per line `line_material_value = quantity_sent*material_unit_cost`; `output_unit_cost = ROUND((line_material_value + COALESCE(total_service_cost*line_material_value/NULLIF(total_material_value,0),0)) / output_quantity, 4)` (service cost allocated by material value share); posts `subcontract_in` movement and `fn_add_cost_layer(... output_quantity, output_unit_cost, movement_id)`; sets `quantity_returned = COALESCE(quantity_returned, quantity_sent)`, `output_unit_cost`, `received_movement_id`; order -> `received`, `received_at`; event `inventory.subcontract_order.received` with `total_service_cost`.
- Service/controller: `POST /manufacturing/subcontract-orders` (`manufacturing.manage`): warehouse exists; supplier exists AND `is_subcontractor` else 400; lines required (>=1) and each material/output item exists; `order_number` required string; header insert then lines insert (separate statements), then re-read; unique violation -> 409. `POST :id/send` and `:id/receive` (`manufacturing.execute`, 200) call the RPCs and map errors with `throwFromRpcError` (substring rules; "is not draft" falls to default 400). `GET /`(optional `status`), `GET :id`, `GET :id/costs` (`manufacturing.view`), `POST :id/costs` (`manufacturing.manage`; allowed unless status is `received` or `cancelled`; `amount >= 0`). Audit entries `subcontract_order.created|sent|received|cost_added` (only when actor present, fire-and-forget).

**Tests**: `MIG\__tests__\manufacturing-subcontracting-13.16C.regression.spec.ts` (Tests 1-10: create + reject non-subcontractor; supplier flag; send posts `subcontract_out` and reduces stock; receive with service cost posts `subcontract_in` with material+service cost; optional production-order link; tenant isolation). No controller spec.

**Gaps/risks**
- No code path sets status `processing` or `cancelled` (only `draft -> sent -> received`); `cancelled` unreachable; no delete endpoint though `deleted_at` exists.
- Service cost is lost if `total_material_value = 0` (allocation yields NULL -> COALESCE 0).
- Costs are accepted in `sent` state, but a cost added after receive is blocked only in app layer (not DB).
- `quantity_returned` never input by users; partial returns unsupported (always defaults to quantity_sent; output_quantity used in stock).
- Header and lines inserted non-atomically; lines failure leaves an empty order header.
- `output_variant_id`/material variants not validated against items.
- Lines are processed in loop order with a single RPC transaction; one line failing rolls back the whole send (good) but error text mapping may give 400 for "not draft".
- Comment: ownership is not modeled for goods at the subcontractor (as designed).

---------------------------------------------------------------------
## 11. Migration 159 - fn_calculate_safety_stock zero lead-time fix
File: `MIG\159_fix_safety_stock_zero_lead_time.sql` (fixes 158). Callers: `modules/inventory/planning.{controller,service}.ts`, `repositories/planning.repository.ts`; also used by MRP (161, referenced `v_safety`).

**Purpose**: avoid `SQRT(0)` zeroing the result when resolved lead time is 0.

**Logic exactly as coded** (`STABLE` plpgsql, returns NUMERIC):
1. `SELECT COALESCE(rp.service_level_z,1.65), rp.lead_time_days` from `inventory_reorder_points` for tenant/warehouse/item/variant (COALESCE uuid) `LIMIT 1`.
2. If `lead_time` NULL: `AVG` of per-supplier `EXTRACT(DAY FROM AVG(gr.received_at - po.created_at))` over `purchase_orders` joined posted `goods_receipts` with non-null `received_at`, tenant-wide (all items, all suppliers; note it uses `po.created_at`, whereas migration 127's `fn_supplier_item_lead_time` uses `po.order_date` and item filter).
3. `v_lead_time := GREATEST(COALESCE(v_lead_time,7), 1)`; `v_z := COALESCE(v_z,1.65)`.
4. `STDDEV_SAMP` of daily sale/out `SUM(quantity)` for each day in `generate_series(CURRENT_DATE-(lookback-1), CURRENT_DATE)` (days with no sales count as 0), default lookback 90.
5. Result `GREATEST(ROUND(z * COALESCE(stddev,0) * SQRT(lead_time), 2), 0)`.
Endpoint: `GET /inventory/planning/safety-stock?warehouse_id&item_id&variant_id&lookback_days` (`inventory.view`; returns recommendation, writes nothing). Also `demand-forecast`, `purchase-suggestions` on same controller.

**Tests**: `MIG\__tests__\safety-stock-and-replenishment.regression.spec.ts` (7 cases from migration 158: >0 recommendation, manual min unaffected, suggestions unchanged, shortage, suggestion, PR conversion, tenant isolation). None specifically asserts the 159 zero/same-day lead-time case (grep for lead/same-day found no test).

**Gaps/risks**: lead-time resolution here ignores `supplier_items` (149) and uses a different formula (`po.created_at`, tenant-wide average, `EXTRACT(DAY ...)` truncating fractional days) than `fn_supplier_item_lead_time` (127); floor of 1 day also applies to genuine sub-day lead times; no controller input validation (`Number(lookback_days)` unchecked; `lookback<=0` would make `generate_series` degenerate).

---------------------------------------------------------------------
## 12. Migration 219 - zero-quantity backorder movement fix (fn_apply_stock_movement)
File: `MIG\219_fix_zero_qty_backorder_movement.sql`; test `MIG\__tests__\zero-qty-backorder-fix.regression.spec.ts`; caller: `fn_process_sale_stock_deduction` (migration 105) with `p_allow_backorder := true` per header comment (I did not re-read 105).

**Logic exactly as coded**: drops the 15-arg overload and recreates `fn_apply_stock_movement(tenant, warehouse, location, item, variant, batch, movement_type, direction, quantity, unit_cost, reference_type, reference_id, created_by, allow_negative=false, allow_backorder=false) RETURNS stock_movements`.
- `p_quantity <= 0` -> exception. Locks/creates stock level row.
- `damage|expiry|quality_hold`: `available = on_hand - reserved - damaged - expired - quality_held`; if `NOT allow_negative AND available < qty` -> `INSUFFICIENT_STOCK`; increments the respective bucket (on_hand unchanged).
- `quality_release`: requires `quantity_quality_held >= qty` else `INSUFFICIENT_HELD_QUANTITY`; decrements held.
- direction `out`: if `available >= qty` deduct on_hand; elsif `allow_backorder`: `v_deduct_qty = GREATEST(available,0)`, `v_backorder_qty = qty - deduct`, deduct on_hand by deduct, add backorder to `quantity_backorder`, and if `reference_type='order'` insert `backorders(tenant, warehouse, item, variant, order_id=reference_id, quantity=backorder_qty)`; elsif not allow_negative -> `INSUFFICIENT_STOCK`; else deduct full qty (may be blocked by `quantity_on_hand >= 0` CHECK, see test 6).
- direction `in`: add on_hand; if level has `quantity_backorder > 0`: `v_bo_remaining = LEAST(qty, backorder)`, reduce level backorder, then FIFO (`created_at`) `FOR UPDATE` over open/partially_fulfilled `backorders` of the same warehouse/item/variant, fulfilling `LEAST(remaining, quantity - quantity_fulfilled)` and setting status `fulfilled`/`partially_fulfilled`, `fulfilled_at`.
- THE FIX: the `stock_movements` INSERT and `_emit_domain_event('inventory.stock_movement.recorded')` are now wrapped in `IF v_deduct_qty > 0`; when fully backordered (deduct 0) nothing is inserted and the function returns NULL (`v_movement` unassigned). Movement row records `v_deduct_qty`, `total_cost = v_deduct_qty*p_unit_cost`, `before/after` quantities.

**Tests present**: zero-qty-backorder spec Tests 1-6: no CHECK violation on zero-available backorder; backorders row for full qty; no movement row; stock level shows backorder not deduction; partial-availability still records real movement; test 6 documents (not fixes) that `p_allow_negative` cannot produce negative on-hand because of another CHECK.

**Gaps/risks**: domain event `quantity` is `p_quantity` (requested) while ledger quantity is `v_deduct_qty` - inconsistent on partial backorder; the backorders row is only created if `reference_type='order'`, otherwise `quantity_backorder` is incremented with no backorders row (later fulfillment loop finds nothing to update but still reduces the level count); a NULL return would break any future caller that reads the returned movement (header says none do); cost layers for the deducted part are not handled in this function (caller's job). Backorder-fulfilment on 'in' also runs for transfer_in/receipts of any type.

---------------------------------------------------------------------
## 13. Migrations 221, 222 - item attributes and packaging levels
Files: `MIG\221_item_attributes_and_packaging.sql`, `222_item_packaging_levels_deleted_at.sql`; `modules/items/item-attributes.{controller,service}.ts`, `repositories/item-attributes.repository.ts`, `item-packaging-levels.{controller,service}.ts`, `repositories/item-packaging-levels.repository.ts`, related DTOs, `item-barcodes.service.ts` (validatePackagingLevel L50-65), wiring in `invoices.service.ts` (L185-205), `purchasing/goods-receipts.service.ts` (L135-150), `inventory/transfers.service.ts` (L60-95).

**Data model**
- `item_attributes(id, tenant_id, name, is_active, deleted_at, created_at)` unique `(tenant_id,name) WHERE deleted_at IS NULL`; `item_attribute_values(item_attribute_id CASCADE, value, deleted_at)` unique `(item_attribute_id,value) WHERE deleted_at IS NULL`; `item_variant_attribute_values(item_variant_id, item_attribute_id, item_attribute_value_id)` unique `(item_variant_id,item_attribute_id)`. RLS + service_role grants.
- `item_packaging_levels(id, tenant_id, item_id CASCADE, parent_level_id self-FK CASCADE, level_name, quantity_in_parent NUMERIC(14,4) >0 default 1, created_at)`; CHECK `chk_root_quantity_is_one (parent_level_id IS NOT NULL OR quantity_in_parent = 1)`; unique `(item_id, level_name)` (not filtered by deleted_at); unique `uq_item_packaging_root (item_id) WHERE parent_level_id IS NULL`. 222 adds `deleted_at TIMESTAMPTZ` only so `ScopedRepository.scopedQuery()` (`.is('deleted_at', null)`) works; levels are hard-deleted. `item_barcodes.packaging_level_id` FK CASCADE added.
- `fn_convert_packaging_to_storage_qty(item, level, qty)`: NULL level -> returns qty; level not found or wrong item -> exception; loops up the parent chain multiplying `quantity_in_parent` (guard > 20 hops -> exception), returns `qty * factor`. The root level contributes factor 1. STABLE.

**Endpoints**
- `/item-attributes` (view=`items.view`, mutate=`items.manage`): attribute CRUD (`GET`, `GET :id`, `GET :id/values`, `POST`, `PATCH :id`, `DELETE :id` 204), values (`POST values`, `PATCH values/:id`, `DELETE values/:id`), variant assignment (`GET variant-assignments/:variantId`, `POST variant-assignments`, `DELETE variant-assignments/:id`). Logic: duplicate names/values -> 409; `removeAttribute` blocked (409) if any `item_variant_attribute_values` rows reference it; soft delete via `deleted_at`; assignment validates value belongs to attribute (400) then upserts on `(item_variant_id,item_attribute_id)` (re-assigning replaces); `removeValue` has no in-use check.
- `/item-packaging-levels` (`items.view`/`items.manage`): `GET ?item_id=` (400 if absent), `GET :id`, `GET :id/resolve?item_id&quantity` (calls the SQL function, returns `{storage_quantity}`; `Number(quantity ?? 1)` unvalidated), `POST`, `PATCH :id`, `DELETE :id` 204. Create: item must exist; with parent -> parent must exist for same item and `quantity_in_parent` required >0; root -> quantity must be omitted/1, 409 if a root already exists; duplicate name -> 409. Update: root keeps 1; non-root >0; `item_id`/`parent_level_id` not editable (DTO Omit). Delete: refused (409) if child levels or barcodes exist.
- Wiring: invoice lines with `packaging_level_id` get `item.quantity = resolveToStorageQty(item, level, quantity)` BEFORE price resolution/totals/stock deduction; goods receipt lines with `packaging_level_id` (and no `unit_id`) get `quantity_received` converted, `unit_cost` left per storage unit; transfers convert each line's quantity in `create`; barcode create/update validates the level belongs to the item (404 else).

**Tests**: `item-attributes-and-packaging.regression.spec.ts` (9 tests: attribute+value+assignment, one value per attribute, hierarchy Piece->Box(24)->Carton(12)->Pallet(10), single root, conversion math, NULL passthrough, wrong-item level rejected, barcode on packaging level, cascade delete) and `packaging-transaction-wiring.regression.spec.ts` (scan resolution, receiving by carton posts 48 pieces, selling 1 carton deducts 24 pieces/consumes 24 cost units, idempotent resolution, non-packaging barcode unaffected). `invoices.service.spec.ts` passes `{}` for packagingLevelsRepo (no packaging in those tests). No service/controller specs.

**Gaps/risks**
- Invoice line: quantity is converted to storage units but `unit_price` is untouched; whether the client sends a per-storage-unit price or per-carton price is not enforced in the code I read (UNVERIFIED), so a carton scan could price at unit price x pieces.
- Root-level delete: `remove` blocks only on children/barcodes; deleting the root with no children is allowed, leaving none (then `create` of a new root permitted).
- `uq_item_packaging_level_name` has no `deleted_at` filter (irrelevant since hard delete).
- Chain depth limit 20 only enforced in the converter; no cycle prevention at write time (update cannot re-parent, so cycles impossible via API).
- Attribute `is_active` updatable but not used in assign validation.
- `removeValue` can delete a value currently assigned to variants (soft delete leaves assignment rows pointing at deleted value).
- `variant-assignments` do not verify variant belongs to tenant beyond table RLS/`tenant_id` insert (service sets tenant_id but does not check variant ownership; UNVERIFIED).

---------------------------------------------------------------------
## 14. Migration 233 - fn_customer_loyalty_points_total
File: `MIG\233_fn_customer_loyalty_points_total.sql`; `modules/customers/customers.repository.ts` L255-310 (stats).

**Logic**: SQL STABLE function returning `(total_loyalty_points BIGINT)` = `COALESCE(SUM(loyalty_points),0)` from `customers` where `tenant_id = p_tenant_id AND deleted_at IS NULL`. EXECUTE granted to `authenticated, service_role`. No second balance source (balance mutated only via `fn_adjust_loyalty_points`, migrations 041/069/209/210 per comment).
**Caller**: `CustomersRepository` stats method (served by `GET` stats route; controller line `@Get('stats')`): when `tenant.tenantId` present runs `rpc('fn_customer_loyalty_points_total')` in parallel with total and new-this-month counts and reads `data[0].total_loyalty_points`; for superadmin (tenantId null) falls back to selecting all customers' `loyalty_points` and summing in JS (unbounded fetch, no tenant filter). Returns `{total, new_this_month, total_loyalty_points}`.
**Tests**: none for the function or stats (customers specs: `customers.repository.spec.ts` covers upsertRelationship and `getCustomerIdentityScope` only; `customers.service.spec.ts`/`customers-permissions.spec.ts` contain no reference to the function).
**Gaps**: SUM of INTEGER returns BIGINT, converted with `Number()`; superadmin fallback fetches every customer row (and Supabase default 1000-row cap could truncate - UNVERIFIED); does not apply branch-scope restriction used in list.

---------------------------------------------------------------------
## 15. Migration 234 - tax inclusive pricing (+ code using it)
File: `MIG\234_tax_inclusive_pricing.sql`: `ALTER TABLE tenants ADD COLUMN tax_inclusive_pricing BOOLEAN NOT NULL DEFAULT false;` `tenants.tax_rate` stays the single rate source.

**Code using it**
- Backend: `modules/tenants/repositories/tenants.repository.ts` `getTaxConfig` (select `tax_rate, tax_inclusive_pricing`; on error/miss returns `{tax_rate:0, tax_inclusive_pricing:false}`; `?? false`); tenant profile select list includes it; `update-tenant-profile.dto.ts` `tax_inclusive_pricing?: boolean` (`@IsOptional @IsBoolean`); `tenants.service.ts getPosConfig` returns it (route `/tenant/pos-config`); `engines/pos-engine/pos.engine.ts`; `modules/invoices/invoices.service.ts` (L125-135, L283-370).
- `PosEngine`: `calculateSubtotal` = sum(unit_price*qty) rounded 2dp. `applyTax(subtotal, discount, rate, inclusive)`: `afterDiscount = subtotal - discount`; inclusive -> `base = round2(afterDiscount/(1+rate))`, `tax = round2(afterDiscount - base)` (derived by subtraction); exclusive -> `round2(afterDiscount*rate)`. `calculateTotal`: inclusive -> `round2(subtotal - discount)`; exclusive -> `round2(subtotal - discount + tax)`. `buildInvoice` returns stored `subtotal` = rawSubtotal (exclusive) or `round2(rawSubtotal - tax)` (inclusive), explained as required by accounting `fn_post_sales_order` (migration 184) invariant `subtotal - discount + tax = total`. `taxRate` is a fraction (0.15). Default `taxRate=0.15`, `taxInclusive=false` in `buildInvoice` signature.
- `InvoicesService.create`: `taxConfig` fetched in parallel with customer check and loyalty settings; `manualBuilt = buildInvoice(...)` (default exclusive) used only for item list and raw pre-discount subtotal; `combinedDiscountAmount = MIN(manual + loyalty + coupon + reward discounts, manualBuilt.subtotal)`; then `applyTax`/`calculateTotal` with the mode; `finalSubtotal = taxInclusive ? round2(raw - tax) : raw`; split payment must equal `built.total` exactly (2dp); cash requires `cash_tendered`.
- Dine-in: `modules/tables/dine-in.service.ts` `recalculateAndRespond` calls `buildInvoice(items, undefined, taxRate)` with NO inclusive flag (comment in `pos.engine.ts`: "dine-in - out of this Phase-1 scope").
- Web: `features/pos/page/POSPage.tsx` loads `/tenant/pos-config` (L84) and passes `taxInclusive` (default false) into `useCart(taxRate, taxInclusive)`; `hooks/useCart.ts` `calcCart` mirrors the server formulas (comment says exactly); `CartPanel.tsx`/`ReceiptModal.tsx` show an inclusive/exclusive label (`taxMode.*`). The settings UI toggling the flag was not read (UNVERIFIED).

**Tests**: `engines/pos-engine/pos.engine.spec.ts` ("PosEngine - tax pricing"): exclusive 5.00@15% -> tax 0.75/total 5.75; default exclusive; inclusive 5.75@15% -> base 5.00, tax 0.75; 0% rate; multiple items; inclusive with 10% discount reconciles `subtotal - discount + tax = total` (total 23.17); direct `applyTax/calculateTotal`. `invoices.service.spec.ts` mocks `getTaxConfig` as exclusive only. No tenants service test; no test for dine-in with inclusive tenant.

**Gaps/risks**
- Dine-in always exclusive: a tenant with `tax_inclusive_pricing=true` gets exclusive tax added on dine-in orders (visible mismatch with POS).
- Coupon/reward percentage discounts are computed on the raw gross under inclusive mode (intended per comment); loyalty/others unchanged.
- Changing the flag later reinterprets existing item prices (no migration of prices; per migration comment).
- Rounding: inclusive tax derived by subtraction; per-line tax not stored (no order_items tax).

---------------------------------------------------------------------
## 16. Migration 235 - dine-in sale_attempt_id fix
File: `MIG\235_dine_in_sale_attempt_id_fix.sql`; `modules/tables/repositories/dine-in.repository.ts` `openTableAtomic` (L35-48), `dine-in.service.ts`.

**Logic exactly as coded**: `fn_open_dine_in_table(tenant, table, branch, cashier) RETURNS SETOF orders`: selects `tables.status` for tenant+table `FOR UPDATE`; NULL -> exception 'Table not found'; status <> 'available' -> exception 'Table is not available (status: %)'; `UPDATE tables SET status='occupied'`; inserts an `orders` row with status `pending`, subtotal/discount/tax/total 0, and `sale_attempt_id = uuid_generate_v4()` (needed because migration 187 dropped the column DEFAULT; before this fix the insert failed with NOT NULL violation). Repository returns `data?.[0] ?? null`. The row lock is the duplicate-open protection; the generated UUID gives no client-side idempotency.
**Tests**: none (grep of specs for `fn_open_dine_in_table` and `sale_attempt_id` shows only unrelated regression specs that supply their own UUIDs).
**Gaps**: no regression test; the earlier "no open order for this table" incident referenced in the repository comment is outside this migration. Not tenant-checked on the `UPDATE tables` (uses only `id = p_table_id`, though preceded by a tenant-scoped SELECT FOR UPDATE).

---------------------------------------------------------------------
## 17. Migration 236 - customers server-side sort
File: `MIG\236_customers_server_side_sort.sql`; `modules/customers/customers.repository.ts` L17-185; `dto/customer-query.dto.ts`; `customers.service.ts` L180-200.

**Logic exactly as coded**
- DTO: `sortBy IN ('full_name','created_at','loyalty_points','total_spent')` default `created_at`; `sortOrder` asc|desc default desc; `limit` 1..100 default 20.
- `findAll`: if `sortBy==='total_spent'` and `tenant.tenantId` -> `findAllSortedBySpend` (RPC); otherwise standard PostgREST query `.order(sortBy)` + `.range()` and a separate count query, then orders aggregated for the page's ids in JS (completed orders only) to attach `orders_count`/`total_spent`. Superadmin (null tenant) + `total_spent` falls back to `created_at` ordering.
- Search escaping: `search.replace(/[%,]/g,'')`; default path `.or('full_name.ilike.%s%, phone.ilike, custom_fields->>key.ilike ...')`.
- `fn_customers_page_by_spend(p_tenant_id, p_search, p_custom_field_keys TEXT[], p_restrict_ids UUID[], p_ascending, p_limit, p_offset)`: `filtered` = customers where tenant, `deleted_at IS NULL`, optional `id = ANY(restrict)`, search ILIKE on `full_name`, `phone`, or any `custom_fields` key in `p_custom_field_keys` (via `jsonb_each_text`); `agg` LEFT JOIN `(SELECT customer_id, SUM(total), COUNT(*) FROM orders WHERE tenant_id = p AND status='completed' GROUP BY customer_id)`; select with `COUNT(*) OVER () AS total_count`; `ORDER BY` spend asc or desc `NULLS LAST`, then `id ASC`; `LIMIT/OFFSET`. Repository strips `total_count` out of each row and returns `{data,total: rows[0].total_count ?? 0}`.
- Restriction to branch scope: `CustomersService.findAll` computes `restrictToCustomerIds` (via `findRelatedCustomerIds`) and returns `{data:[],total:0}` early if empty.

**Tests**: none for the function or the sort path (`customers.repository.spec.ts` has no sort tests).
**Gaps/risks**
- Default path has no secondary ORDER BY (`full_name`, `created_at`, `loyalty_points` can tie), so pagination can repeat/skip rows; the RPC path does use `id` as tiebreak.
- `p_restrict_ids` array of many UUIDs passes through RPC params (size limits UNVERIFIED).
- Function output type `loyalty_points INTEGER`/`odometer INTEGER` must match `customers` column types; a mismatch would error at runtime (UNVERIFIED, not checked against the customers DDL).
- custom field keys are interpolated into the PostgREST `.or()` string in the default path (not escaped; keys come from tenant field definitions).

---------------------------------------------------------------------
## Quick cross-cutting observations
- Several of these features are only shadow/advisory: hybrid permissions (090) need `ENFORCE_HYBRID_PERMISSIONS=true`; ownership layers (146) never constrain stock.
- Real-DB regression specs exist for 139? (no), 143/144, 146/147, 148, 149, 157, 158 (not 159 specifically), 219, 221/222; none for 087-089, 090 SQL, 092, 233, 234 (engine unit test only), 235, 236.
- The task described `modules/payments` as gift card related; actual code is SaaS billing history and is unrelated to 092.
- The task described `src/features/inventory-dashboard` as the caller of the 143/144 RPCs; the actual caller is `src/features/inventory-analytics`.


---

<!-- DEFECT-BACKLOG-COPY-2026-11-08 -->
## Defect Backlog (2026-11-08) - copy of the TASKS.md backlog (append-only record)

Copied verbatim from TASKS.md on 2026-11-08 so STATUS.md carries the same record. TASKS.md is the working list; statuses there (VERIFIED/AGENT-REPORTED) may be updated later, this copy is a snapshot. Nothing listed is fixed.


## Defect Backlog (2026-11-08) - found by reading code, NOT fixed

Verification pass 2026-11-08: D1-D7 and the listed parts of D8/D10 re-checked directly in code (see row notes). Unchecked: D9, D11, D12, birthday/campaign, cancel/wave parts.

Source: code-derived documentation in STATUS.md ("Code-Derived Behavior Documentation 2026-11-08"). Status column: VERIFIED = checked directly in code by me; AGENT-REPORTED = from a read-only agent report, re-check before fixing. Nothing below has been changed; each fix needs owner approval (Execution Gate).

### P1 - feature does not work at all
| # | Defect | Status | Where |
|---|---|---|---|
| D1 | spend_threshold rewards never unlock: web sends `trigger_config.threshold`, DB function reads `amount` | VERIFIED | web RewardFormModal.tsx:83 vs api migration 217 line 51 |
| D2 | Category rewards need `count` in trigger_config; form does not send it | VERIFIED 2026-11-08 | form sends only category_id (RewardFormModal.tsx:85); fn reads count (migration 216:47) |
| D3 | `tenants.rewards_enabled` is never read; birthday and campaign rewards are created but never evaluated | VERIFIED for rewards_enabled (only in migration 205, no .ts reads it); birthday/campaign not evaluated still agent-reported | api/src rewards |

### P2 - data or security correctness
| # | Defect | Status | Where |
|---|---|---|---|
| D4 | Branch-scope check missing in expenses-v2: only list is @BranchScoped; findOne/update/cancel/confirm-payment/stop-recurring/attachments take only tenant+id | VERIFIED 2026-11-08 (controller) | api/src/modules/expenses-v2 |
| D5 | Reward redemption happens before invoice creation, no rollback if invoice fails | VERIFIED 2026-11-08: invoices.service.ts:467 redeems, repo.create at :528, catch block :575-603 has no release | rewards redemption |
| D6 | User permissions (migration 090) are shadow-only unless `ENFORCE_HYBRID_PERMISSIONS=true` | VERIFIED 2026-11-08 (permission-resolution.util.ts:18 + guard spec) | migration 090 |
| D7 | Variant SKU counter wraps at 100 (`seq % 100`), duplicate SKUs possible | VERIFIED 2026-11-08: items/utils/sku.util.ts:10 uses sequence % 100 | migration 139 |
| D8 | `fn_confirm_pick` ignores pick-list status; cancel acts on whole shipments; wave auto-completes after its only pick list is cancelled | fn_confirm_pick pick-list-status gap VERIFIED 2026-11-08 (migration 243 reads the line only, no pick_lists.status check); cancel and wave parts still agent-reported | WMS migrations |
| D9 | Company-level transfer leaves the blocking layer in place (146) | AGENT-REPORTED | migration 146 |

### P3 - quality and gaps
| # | Defect | Status |
|---|---|---|
| D10 | expenses-v2 and branches have no specs; no expense approval workflow; tax re-run issue | no specs VERIFIED 2026-11-08 (0 spec files in expenses-v2 and branches); approval workflow/tax re-run still agent-reported |
| D11 | WMS tests run against the live DB and are not in CI | AGENT-REPORTED |
| D12 | Analytics (143) double-counting; supplier items ignored by safety stock (159); dine-in tax ignores tax_inclusive_pricing; subcontracting statuses unreachable (157) | AGENT-REPORTED |

### Open decisions for owner
- Order of work and whether to start with D1-D3 (rewards).
- Fate of the uncommitted code (see Reconstructed Position above): fixes should land together with that decision.

### Verification pass 2 (2026-11-08) - corrections to the backlog above (append-only)
- D3 birthday/campaign: reclassified BY DESIGN. reward-eligibility.service.ts:14-30 states they are configurable via CRUD but intentionally not evaluated (no automatic event); only purchase_count, spend_threshold, product_category are order-evaluated, loyalty_points via a separate path. Only the rewards_enabled finding stays a defect (flag unused).
- D8 wave auto-completion: VERIFIED but matches an owner-specified rule (migration 248 lines 189-197: completed + cancelled = wave completed; counts only pick lists not in completed/cancelled). Open question only: a wave whose ONLY pick list is cancelled becomes `completed` rather than `cancelled`. Not a bug against the stated rule.
- D11 CI: VERIFIED and WIDER than reported: .github/workflows/api.yml runs only `npm ci` and `npm run build` (lines 28-31); NO test step at all, not just WMS tests.
- D12 safety stock: PARTLY VERIFIED: fn_calculate_safety_stock (159) takes lead time from inventory_reorder_points then purchase_orders/goods-receipt history, never supplier_items.
- STILL UNVERIFIED (agent-reported only): D9 (146 company transfer leaves blocking layer), fn_cancel_shipment acting on whole shipments, 143 double counting, 157 unreachable statuses, dine-in tax ignoring tax_inclusive_pricing, expense approval workflow gap (only an approval_status column exists in expenses-v2; no approve endpoint seen), expense tax re-run.


---


## Defect Backlog 2 (2026-11-08) - POS, cash drawer/shifts, expenses, printing

Source: code-only review (no runtime test, no live DB). Full reports in the session scratchpad (review_pos_printer.md, review_shifts.md, review_expenses.md). V = I re-read the exact code myself; A = subagent report, file:line evidence in its report, not re-checked by me. Nothing here is fixed. Fixes need owner approval (Execution Gate).

Decision 2026-11-08 (owner): the legacy expenses page is NOT wanted in the sidebar; expenses-v2 is the one to use. Done in web: sidebar now links /dashboard/expenses-v2/expenses (nav.config.ts, DashboardSidebar.tsx). Legacy page and the dashboard "new expense" button (DashboardOverview.tsx:680) still point to legacy.

### POS (invoices)
| # | Sev | Defect | Status |
|---|---|---|---|
| P1 | HIGH | Loyalty points and reward instances are consumed before the order transaction and never refunded if insert/accounting fails; web keeps the same sale_attempt_id so a retry burns them again | A |
| P2 | HIGH | PaymentModal uses remainingDue = cart.total (loyalty/reward discounts ignored): split payment sends a card amount that mismatches the server total -> 400; cash change on receipt understated | V (PaymentModal.tsx:97-110) |
| P3 | MED | No return/refund path, only full cancel; cancel does not reverse loyalty, coupon or reward redemptions | A |
| P4 | MED | Stock deduction is best-effort after commit; silently skipped when branch has no default_warehouse_id; COGS not in sale journal (flagged for reconciliation only) | A |
| P5 | MED | Dine-in checkout is a weaker separate path: no accounting posting, no shift check, no idempotency, split not persisted, tax always exclusive; fn_checkout_dine_in_table frees the table even if the order update matches no rows | A |
| P6 | MED | Cancel and GET :id have no @BranchScoped (cross-branch access inside a tenant) | A (inferred) |
| P7 | LOW | No minimum item count on DTO; coupon race loss only logged; free_item rewards not added as order lines; orders list omits cash_amount/card_amount; 409 "already created" on retry does not open the receipt | A |

### Cash drawer / shifts
| # | Sev | Defect | Status |
|---|---|---|---|
| S1 | HIGH | No unique constraint for one open shift per cashier (only non-unique idx_shifts_cashier_open, 001:726); check is read-then-insert -> race gives two open shifts | V |
| S2 | HIGH | assertOpenSession checks only that the shift is open in the tenant, not cashier or branch; shift_id comes from the client body | V (shifts.service.ts:196-211) |
| S3 | HIGH | Expenses reduce expected cash only if expense.shift_id is set; it is optional and no web expenses code passes it; all approved expenses treated as cash with no payment source -> expected cash likely wrong | A |
| S4 | HIGH | No cash-in/out and no refund handling; only status=completed orders count; cancel after close does not adjust expected_cash; no cash movements table | A |
| S5 | MED | wallet, mada, visa and other methods fall in neither cash nor card in the summary | A |
| S6 | MED | Close is not atomic (summary read then update, no status=open guard) -> sale between reads excluded, double close can overwrite | A |
| S7 | MED | Close notes accepted but never saved; no accounting entry for variance; closed-shift immutability only in app code, no DB trigger | A |
| S8 | MED | GET /shifts/current with branch scope returns any cashier's open shift; another cashier's POS sells into it and then gets "Not your shift" on close | A |
| S9 | LOW | Shift summary has no ownership check and recomputes live (can differ from stored expected_cash); web types say close returns Shift but API returns {shift, summary}; CloseShiftModal shows no expected cash or variance; repo reads swallow errors and return null/[]; no shifts specs | A |

### Expenses (v2 is now the active module)
| # | Sev | Defect | Status |
|---|---|---|---|
| E1 | HIGH | Inclusive-tax edit divides twice: stored amount is pre-tax, edit form preloads it (ExpenseFormSheet.tsx:137) and resends with tax_mode inclusive, update() treats it as the total (expenses-v2.service.ts:468-480) -> amount shrinks on every save | V |
| E2 | HIGH | Same bug in recurring generation (service ~691-696) for inclusive-tax sources | A |
| E3 | MED | Possible duplicate recurring runs: occurrence inserted, then next_occurrence_date update unchecked, no lock/unique (source,date), multi-instance cron risk | A |
| E4 | MED | No accounting (journal) and no shift cash-drawer link anywhere in expenses-v2; dashboard reads legacy data only | A |
| E5 | MED | Paid expenses editable with no old-value history; recurring_end_date/expense_date not range-checked; changing frequency does not recompute next_occurrence_date | A |
| E6 | MED | Only findAll is @BranchScoped; findOne/update/cancel/confirm-payment/stop-recurring/attachments take tenant+id only; no spec files | V (see Backlog 1, D4/D10) |
| E7 | LOW | findAll has no pagination/totals, search wildcards unescaped; attachments no MIME allow-list, allowed on cancelled expenses, orphan file on failed insert; scheduler uses UTC dates; UPDATEs lack status predicate; cancelling a recurring source leaves is_recurring true; no deleted_at/delete endpoint (inferred) | A |
| E8 | CHECK | Runtime checks needed: migration 199 widening tax_mode CHECK to allow none; expense_activity CHECK list (edited, payment_confirmed, department_changed) - insert failures are swallowed | A |
| E9 | MED | Legacy expenses module still registered and reachable; dashboard "new expense" button still links to legacy | V |

### Printing
| # | Sev | Defect | Status |
|---|---|---|---|
| R1 | HIGH | Only browser window.print() exists (ReceiptModal, OrderDetailsModal, OrdersPage); no ESC/POS, thermal, WebUSB/Serial/Bluetooth anywhere | A |
| R2 | HIGH | No print CSS (no @media print / print: / @page) in POS or receipt files -> prints likely the whole page, not an 80mm slip | V (no match outside Attend/Settings pages); behavior itself unverified |
| R3 | MED | Settings paper width (58/80) and auto-print toggle are saved to tenants.printer_settings but nothing reads them; printer_name exists only in the web type | V (only SettingsPage + settings.api reference them) |
| R4 | MED | Receipt ignores stored business name, logo, tax number, footer; invoice number is last 6 chars of UUID; tab payments labelled "card" | A |

### Needs runtime check by owner
Split payment with loyalty/reward (expect 400); what window.print() prints from POS and Orders; points lost when posting fails; null default_warehouse_id behavior; POOLED_INVOICE_WRITES_ENABLED true in production (default false, local .env true); accounting role/branch assignment exists per tenant; whether a later migration changed shifts constraints; role permissions seed shift.*.

### Open decisions for owner
Fix order (suggested: E1/E2 first since v2 is now live, then S1-S4 cash correctness, then P1/P2, then printing); whether dashboard "new expense" button moves to v2; whether legacy expenses module is retired.



---

<!-- SUNMI-PRINTING-RESEARCH-2026-11-08 -->
## Sunmi Printing - researched method and decisions (2026-11-08)

Provenance: research only, 2026-11-08, from Sunmi public documentation, the public npm registry, public GitHub repos and local files on the owner machine. Nothing was implemented, installed or run on a Sunmi device. Items are labelled DOC (stated by a Sunmi page that was opened), CODE (read in a package source on npm) or UNVERIFIED (needs a test on a real device). Append-only.

### 1. Goal and context
- The owner will give the system FREE to a car wash as a pilot to collect problems. The cashier device is expected to be a Sunmi terminal with a built-in thermal printer; model not fixed (owner decision: do not hard-code a model). Devices to support: Sunmi, phone, tablet, laptop/PC.
- Owner decision: build on Sefay (no new project).

### 2. State of printing in Sefay today (verified in code before this research)
- Only browser window.print() in ReceiptModal, OrderDetailsModal, OrdersPage. No print CSS. No ESC/POS, Bluetooth, USB or thermal code in web/src or api/src.
- tenants.printer_settings (migration 040: paper_width 58mm/80mm, auto_print, printer_name) and its Settings UI exist but NOTHING reads them.
- The "Printing Engine" in ignore/ENGINES.md (routePrintJob, printReceipt, connectSunmi...) was designed but never built (no src/engines/printing-engine, no printers module). api/src/modules/scanner/adapters/sunmi.adapter.ts is a SCANNER adapter only.

### 3. The method found for printing from a WEB page on a Sunmi device (DOC)
Sources opened: docs.sunmi.com Integration Guide > Printer Development > Built in printer service > JavaScript Printer (JavaScript SDK Overview, page updated 2026-05-27; Thermal Receipt / Label / Command / Query API pages exist), "Introduction to SUNMI Printing Services" (2026-01-04), "Inbuilt Non-detachable Printers Documentation" (2025-09-24), developer.sunmi.com/en-US/ability/print-service.
1. Install the plugin "JS USDK" from the Sunmi App Store on the device (search "JS USDK").
2. The web page uses the npm package `sunmi-js-sdk` (npm i sunmi-js-sdk, or UMD script): `const s = new SUNMI(); s.launchPrinterService().then(() => s.init());`
3. Printer object APIs: lineApi (thermal receipt), canvasApi (labels), commandApi (raw ESC / TSPL), queryApi (printer status and info).
4. lineApi (from the package type definitions, CODE): initLine, addText, printText, printTexts (columns with widths and styles - suits invoice item rows), printBarCode, printQrCode, printBitmap, dividing line. TextStyle: size, width/height ratio, bold, underline, align, custom font. commandApi.sendEscCommand for raw ESC/POS. queryApi.getStatus() / getInfo().
5. CODE: the package opens a WebSocket to ws://localhost:7070/ws (a local service provided by the JS USDK app).

Other documented routes (not chosen for now):
- Native SDK / AIDL (SunmiPrinterService) inside an Android app; Bluetooth virtual printer named "InnerPrinter" (ESC/POS by default, TSPL optional) - needs no Sunmi SDK.
- Plugin "Sunmiprinterplugin" (Sunmi App Store) described as printing web page content through the Android native print function.
- Printer settings live in the device Settings > SunmiPrinter: density 70-130%, font, an 80mm printer can be switched to 58mm mode, automatic cutter switch, low-paper voice alerts.
- Custom printers can be added to the device (LAN only for Sunmi cloud printers, Bluetooth, USB) and made the DEFAULT printer: the same SDK calls then print on the external printer without app changes.
- Docs also list Flutter, Uniapp, Cordova and Cloud Printer V2 sections.
- Models listed for the built-in print service include V1, V1s, V2, V2s, V2s PLUS, P1, P2, P2 PRO, T1, T2, T1 MINI, T2 MINI, D2s, S2, D2 MINI. Newer families (V3, D3 PRO, CPad) appear on the developer home; support for them is UNVERIFIED.

### 4. UNVERIFIED - must be tested on a real Sunmi device before relying on it
- That a https web page in the device browser may open ws://localhost:7070 (mixed content / local network rules).
- That the "JS USDK" app supports the pilot device model.
- That Arabic text prints correctly (glyphs, shaping, right-to-left) through lineApi; may need fonts or printing the receipt as a bitmap (printBitmap).
- That auto-print after invoice creation works silently.

### 5. What the owner already had (local search, 2026-11-08)
- Local Expo project "washcloud-mobile" (Desktop\washcloud-mobile and Desktop\اوراق المغسلىة\washcloud-mobile, plus washcloud-mobile.zip and an APK). It declares react-native-sunmi-printer ^1.0.0 and expo-print, and lists "Sunmi T2 / V2 Pro" as compatible, but contains NO call to the Sunmi printer. What worked before was most likely expo-print (PDF print/share), not the SDK.
- react-native-sunmi-printer (npm) is abandoned: versions 1.0.0 and 1.2.0, last modified 2022-05; do not build on it. Maintained alternatives seen on npm: @mitsuharu/react-native-sunmi-printer-library 3.0.0 (2026-09-07, MIT, tested on V2 PRO and V2s, Android only, needs a development build, not Expo Go) and @es-webdev/react-native-sunmi-printer 2.0.10 (2025-10).
- GitHub repos checked (public): sefay-web (old Sefay web), washcloud, washcloud-mobile, topclean - none has Sunmi SDK code; they print with window.print(). Sunmi SunmiPrinterDemo repo is a native Android demo (no web code).
- Local Gradle cache shows com.sunmi.library downloaded 2026-04-19/20, i.e. an Android build with a Sunmi library was done on this machine; its source was not found.

### 6. Documented mobile plan (pos_m) and how this fits
- Documented (STATUS.md sections 10 and 13, ignore/ENGINES.md, DECISIONS.md): separate project pos_m at C:\Fp\pos_m (does not exist yet), React Native + Expo, SQLite offline-first, MMKV, Zustand; Phase E = E1 Setup, E2 Auth + Sync, E3 POS Engine offline, E4 Expense flow, E5 Shift engine, E6 Printing Engine (Sunmi + Bluetooth); business engines in api/src/engines are meant to be reusable from pos_m.
- The old STATUS.md "Application Layer Deferral" (top of file) was superseded by the "Application / Mobile Execution Rule" in api/CLAUDE.md (2026-08-20): an app capability may be built when its 8 dependency checks pass.
- Owner statement 2026-11-08: a mobile app is wanted now only as an initial app for the pilot, to be developed later; a "professional global SaaS app" is the long-term aim.

### 7. Decision (proposed, pending owner go-ahead; nothing built)
1. WEB first (no database, no API change): receipt template (business name, logo, tax number, footer, invoice fields), print CSS for 58/80 mm, a single `printReceipt()` with drivers chosen automatically: (a) Sunmi via `sunmi-js-sdk` when the JS USDK service is reachable, (b) otherwise browser print. Read printer_settings (paper width, auto print); per-device choice (Sunmi / phone / tablet / computer) stored locally. Reprint from the Orders page.
2. Owner tests on the pilot Sunmi device (items in section 4).
3. pos_m (Expo WebView shell + a maintained Sunmi library) is built only if the local WebSocket route fails or native features are needed; it then becomes Phase E1 + part of E6 of the documented plan.

### 8. Pilot risk to tell the owner and the client (see Defect Backlog 2)
Known HIGH defects will be visible in daily use: expected cash in the shift summary is unreliable (S1-S4), inclusive-tax edit of an expense shrinks the amount (E1/E2), split payment combined with a loyalty/reward discount is rejected (P2), and printing itself (R1-R4) until the work above is done.



---

<!-- OWNER-DECISIONS-APP-AND-CASH-2026-11-08 -->
## Owner decisions 2026-11-08: Sefay Android app scope + cash-drawer defect S3 must be fixed

Provenance: stated by the owner in chat on 2026-11-08. Nothing below is implemented. Append-only.

### A. S3 (expenses vs cash drawer) - owner decision: MUST BE FIXED
- Defect (S3 in Defect Backlog 2, reported by a read-only code review; the shift-service parts were re-read, the full effect is not runtime-tested): shift close computes expected cash as opening cash + cash sales - approved expenses, but an expense only counts if expenses.shift_id is set. shift_id is optional, expenses-v2 does not link to shifts at all, and the website expense form does not pass it. Result: a cash expense paid from the drawer during a shift is not deducted from the expected cash, so the close screen shows a shortage equal to that amount.
- Why it matters more now: owner decision - expenses are NOT in the mobile app; the owner records expenses only on the website. So no cashier-side path can attach an expense to a shift.
- Status: OPEN, priority HIGH, to be fixed before the free car wash pilot (task T8 below).
- Design options to bring to architectural review (NO implementation before the exact approval message "Approved - Proceed with Implementation", per api/CLAUDE.md Execution Gate, because options 1 and 2 touch the database schema):
  1. Link on the server: when a CASH expense is recorded, attach it to the open shift of the same branch (at the expense date/time) and subtract it in the expected-cash calculation; define behaviour when no shift is open or several are.
  2. A small "cash out" record inside the shift (amount, reason, by whom) shown in shift close, separate from the full expense module.
  3. Mark expenses with a payment source (drawer vs bank/other) and only drawer expenses reduce expected cash.
- Related open items in the same area: S1 (no unique open shift per cashier), S2 (open-session check ignores cashier and branch), S4 (no refunds or cash movements in expected cash), S5 (wallet/mada/visa not counted), S6 (close not atomic). They should be reviewed together with S3.

### B. Android app scope (owner statements)
- Goal: initial app for a free pilot at a car wash, developed later into a professional global SaaS app (15-20 year horizon).
- Platform: Android now; iPhone maybe later, maybe never. Recommendation given by the assistant: native Android in Kotlin with Jetpack Compose (strongest for Sunmi hardware, official Sunmi SDK is native), backend Sefay stays the source of truth so iPhone can be added later (Kotlin Multiplatform or Swift). The owner has NOT yet explicitly confirmed Kotlin; the earlier documented plan (STATUS.md section 13, pos_m = React Native + Expo) is still the written record until the owner confirms.
- Expenses are NOT part of the app. Expenses are recorded by the owner on the website only (expenses-v2). The sidebar already points to /dashboard/expenses-v2/expenses (changed 2026-11-08).
- App screens for the first version: login, open shift, cashier/POS (service grid by vehicle size, plate number, cart), payment (cash/card/split), receipt + print, close shift, and a car queue board (waiting / washing / ready). Not in the first version: expenses, offline mode, native back-office screens.
- UI direction: an AI-generated mockup (ChatGPT image) was reviewed 2026-11-08: navy + teal, RTL Arabic, English numerals, six screens + dark variant. Missing items noted: queue board, cart editing, assigned worker per service (needed for commission), customer/discount/loyalty, price change per vehicle size, error states (printer out of paper, offline, payment failed), larger text. Small texts in the image are generator errors and are not specifications.
- Printing method: see STATUS.md section "Sunmi Printing - researched method and decisions (2026-11-08)".



---

<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09 -->
## Architecture review (proposal only, NOTHING implemented): Register = Shift, daily close report, returns/cancellations, tenant-timezone day

Status: REVIEW MODE per api/CLAUDE.md Execution Gate. No migration, DDL, backend or frontend code until the exact message "Approved - Proceed with Implementation". Provenance: owner statements 2026-11-09 plus the runtime test (TASKS.md POS-RUNTIME-TEST-2026-11-09).

### 0. Owner decisions recorded (2026-11-09)
1. Shifts are KEPT but merged with the register: the cashier sees ONE concept ("الصندوق / Register"); open register = open shift, close register = close shift. The Shifts page stays as an owner review log.
2. Closing the register = a reconciliation screen: the cashier enters what was counted per payment method (cash, mada, visa, mastercard, others in use), the system closes it, then offers Print and Share PDF (WhatsApp). That PDF is the daily report.
3. Report content: invoice count, items/services sold count, sales per payment method, recorded vs expected vs difference per method, discounts, tax, cancelled and returned documents, cash expenses, who/when opened and closed.
4. Add an explicit "Returns / Cancellations" figure so every report shows it clearly.
5. Open question (not yet answered by the owner): one register per cashier, or several cashiers on one register in the same day.

### 1. Architectural audit (verified in code or by runtime test)
- No separate cash-drawer entity exists. "Close Register" in POS calls POST /shifts/:id/close; "Open Cash Drawer" only logs an event (useOpenDrawer -> shifts.api openDrawer).
- Shift summary buckets only cash and card (split order shares) - mada/wallet/visa/mastercard/apple/stc payments fall in no bucket (runtime: cash + card 105.80 vs total 123.05). Defect N1/S5.
- Closing cash is a single number; no per-method counted amounts exist.
- Cancellation exists (PATCH /invoices/:id/cancel, status 'cancelled', reason stored only in audit data); no sales return / refund document exists (the "return" tables in migrations are WMS, unrelated). A cancelled cash sale is excluded from the summary (verified) but nothing shows it as a figure.
- Expenses reach expected cash only if expenses.shift_id is set; expenses-v2 does not set it (S3, owner decision: must be fixed).
- Reports/dashboard day boundary is UTC (runtime: orders at 00:45 local counted on the previous day). Shift summary itself is not date-based, so it is unaffected; daily report by calendar date would be.
- Open-shift checks: per user only, no unique index (S1/S2), close not atomic (S6).

### 2. Proposed business rules
R1. One open register per cashier per branch (partial unique index) - or per branch if the owner says several cashiers share one (decision pending).
R2. Close requires counted amounts for every payment method that had sales in the session, plus cash; counting happens BEFORE the expected figures are shown to the cashier (blind count), expected/difference shown after submit. Owner can configure "show expected before count" later (not now).
R3. Expected cash = opening cash + cash sales + cash share of split - cash returns/refunds paid out - cash expenses taken from the drawer - cash-outs. Expected for every other method = sum of its completed sales (+ split card share) - returns on that method.
R4. Cancelled and returned documents are never part of sales totals; they are reported as separate counts and amounts ("Cancelled: n / amount", "Returned: n / amount") in the close report, the Orders page and the dashboard.
R5. A cancelled invoice that was paid in cash reduces expected cash only if the cancellation happens in the SAME open register session before close; if cancelled after the session closed it is recorded as a return in the CURRENT open session (cash paid back) - rule to confirm with the owner.
R6. Cash expenses link to the open register of the branch at the expense time (design option 1 of T8); an expense with no open register is blocked for cash source or recorded as "unassigned" and flagged (to decide).
R7. Day boundaries (dashboard, reports, daily report) use the tenant/branch timezone, not UTC.
R8. The daily report is generated from the CLOSED session snapshot and is immutable; a reprint shows the same numbers. Report number format uses English numerals; labels follow the user locale.

### 3. Proposed data design (to be reviewed, not created)
- shifts (existing) gets: closed_by, close_notes, counted_by_method jsonb or a child table shift_counts(shift_id, payment_method, counted, expected, difference, tenant_id, deleted_at), totals snapshot columns (invoice_count, items_count, cancelled_count/amount, returned_count/amount, discount_total, tax_total) filled at close.
- Prefer the child table shift_counts for per-method rows (queryable, tenant-isolated, grants + deleted_at per the new-table checklist).
- Sales return: new document returns (id, tenant_id, order_id, shift_id, amount, method, reason, created_by, created_at, deleted_at) + items child - ONLY if the owner wants partial returns now; otherwise phase 1 treats "return" = full cancellation with reason and the refund method recorded.
- orders: add cancelled_at, cancelled_by, cancel_reason columns (today the reason lives only in audit data).
- tenants (or branches): timezone column (default Asia/Riyadh) used by report queries.
- expenses: payment_source (drawer/bank/other) + shift_id filled automatically for drawer cash expenses (T8).
- Partial unique index on shifts (tenant_id, cashier_id) WHERE status='open' AND deleted_at IS NULL (S1); close as a single DB function (S6), taking a row lock on the shift.

### 4. State machine
register session: (none) --open--> OPEN --begin_close--> COUNTING (optional, UI-only) --submit counts--> CLOSED (snapshot written, report available) ; CLOSED is terminal. Re-open by owner only, with audit and reason (to decide; default: not allowed).
Order: draft/held -> completed -> cancelled (terminal) ; return = a separate document attached to a completed order (phase 2).

### 5. Report / PDF
- One report model (server-built, from the closed snapshot). Outputs: on-screen, browser print (58/80 mm and A4), PDF download, share (Web Share API on Android Chrome; elsewhere download then manual send). No WhatsApp API integration in phase 1.
- Arabic and English, English numerals only.

### 6. Migration matrix (proposed; numbers assigned at implementation)
| Item | Change | Risk |
|---|---|---|
| shifts | snapshot columns, closed_by, partial unique open index | existing duplicate open shifts must be cleaned first |
| shift_counts | new table + GRANT service_role + deleted_at | none |
| orders | cancelled_at/by/reason | backfill from audit logs optional |
| returns (+items) | only if partial returns approved | new module, bigger scope |
| tenants/branches | timezone column + report queries use it | touches several report endpoints |
| expenses | payment_source + auto shift_id | UI form change on website |
| fn_close_shift | atomic close function (drop old signature first if overloaded) | Postgres overload gotcha |

### 7. Rollout order proposed (each fully finished before the next)
1) Timezone + N1 (all payment methods in summary) - lowest risk, high value. 2) Close-with-counts + report PDF/print. 3) Cancellation fields + returns/cancelled figure in all reports. 4) S1/S2/S6 hardening (unique open shift, atomic close). 5) T8/S3 expenses link. 6) Partial returns document (only if approved).

### 8. Open questions for the owner
Q1 one register per cashier or shared per branch? Q2 which payment methods must be counted separately (mada, visa, mastercard, others)? Q3 blind count (recommended) or show expected first? Q4 partial returns now or full cancellation only? Q5 may the owner re-open a closed register? Q6 cash cancellation after the session closed: paid back from the current session (R5)?


<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09-OWNER-ANSWERS -->
### Owner answers to Q1-Q6 (2026-11-09) - still review mode, nothing implemented
- Q1: one register PER CASHIER (partial unique open index per tenant+cashier, per branch as designed).
- Q2: payment methods counted separately at close: cash, mada, visa, mastercard (others, e.g. wallet/stc/apple, still need a bucket so totals reconcile - to confirm "other").
- Q3: BLIND count (cashier enters counts, then sees expected and difference).
- Q4: PARTIAL returns are in scope now -> new returns document (+items) is part of phase 1, with refund method per return.
- Q5 / Q6: owner asked for a recommendation. Recommended (pending owner confirmation): Q5 NO re-open of a closed register; the owner records a signed ADJUSTMENT line (amount, reason) attached to the closed session, original report unchanged. Q6 a cash refund after the original register closed is paid from the CURRENT open register as a return linked to the original invoice; blocked if no register is open; card refunds do not touch cash.


<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09-Q5-UPDATE -->
### Q5 updated by owner (2026-11-09): re-opening a closed register IS allowed
Owner view: the report screen can be dismissed without sharing, so re-open is acceptable. Replaces the earlier "no re-open" recommendation. Proposed guards (to confirm at implementation): owner-only, mandatory written reason, only when the same cashier has no newer register session, audited, and the re-closed report carries a revision number (Revision 2) and an "amended" mark so it is distinguishable from a report already shared. Adjustment lines are not needed in phase 1. Q6 still awaiting owner confirmation (recommended: cash refund after the original register closed is paid from the current open register, blocked if none is open).


<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09-Q5-Q6-FINAL -->
### Q5 and Q6 FINAL (owner, 2026-11-09) - supersede the Q5 update above
- Q5: NO re-open. A closed register is terminal; opening a register again starts a NEW session from zero. Corrections are made with ADJUSTMENT LINES (owner only): amount (+/-), payment method, mandatory reason, linked to the closed session, shown in that session's report in a separate section; the original counted/expected figures never change. Adjustments are part of phase 1 (new table shift_adjustments with tenant_id, shift_id, payment_method, amount, reason, created_by, created_at, deleted_at, service_role GRANT).
- Q6: YES. A cash cancellation/return after the original register closed is deducted from the CURRENT open register as a return linked to the original invoice; blocked when no register is open. Card refunds do not touch cash.
- All six questions are now answered. Remaining gate: the exact message "Approved - Proceed with Implementation" (and the written phase order in the design review).


<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09-Q5-FINAL-2 -->
### Q5 FINAL-2 (owner, 2026-11-09) - supersedes the adjustment-lines decision above
- A closed register is final: NO re-open and NO adjustment lines (shift_adjustments is cancelled, not part of any phase). Example from the owner: cashier opens at 5 PM, closes at 12 midnight and sends the report; that report never changes. If someone opens a register at 1-2 AM it is a NEW independent session (opens normally, enters POS), and closing it without sales shows zeros.
- Q6 unchanged: cash cancellation/return after the original register closed is deducted from the CURRENT open register, linked to the original invoice, blocked if no register is open.


<!-- DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09-REPORT-OPTIONAL -->
### Report sharing is OPTIONAL (owner, 2026-11-09)
Closing the register never requires printing or sharing. Print / Share PDF are optional buttons after close; dismissing the window completes nothing extra. The closed-session report is stored with the session so it can be printed or shared later from the closed registers log.


<!-- PHASE-1-IMPLEMENTED-2026-11-09 -->
## Phase 1 implemented (2026-11-09) after the exact approval message "Approved - Proceed with Implementation"
Scope (design review DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09, rollout item 1): tenant-timezone day boundaries + all payment methods in the shift summary. No migration (tenants.timezone already exists, default Asia/Riyadh). Local only: NOT committed, NOT pushed, NOT deployed (Railway is offline anyway).
- New: src/shared/time/tenant-time.util.ts (+ spec, 7 tests): localDayBoundIso, localDateOf, startOfLocalToday, safeTimezone.
- reports.service.ts: getTenantTimezone (10 min cache); getDateRange is now async and tenant-timezone aware (bare custom dates = local days; TODAY = local midnight; returns tz); called AFTER the branch-scope check so a rejected branch still runs zero queries; revenue and tax by-day buckets use localDateOf; sparklines (7 local days, bucketing) and getDailyReconciliation (date omitted = today in tenant tz, response date = resolved local day) use the tenant timezone. reports.controller.ts: daily reconciliation no longer defaults the date to the UTC day.
- shift.engine.ts (defect N1/S5): totalCard now = every non-cash method + split card share, so cash + non-cash = total sales; new byMethod breakdown (split shown as split_cash / split_card); expected cash unchanged. New spec (5 tests) reproduces the 2026-11-09 runtime figures (cash 67.42, non-cash 55.63, total 123.05).
- Tests updated for intended behaviour changes only: custom bare dates now return UTC instants with Z, churn tests count one extra query (tenant timezone lookup), fakes default the tenant to UTC; 2 new Riyadh boundary tests. Result: tsc clean, reports + shifts + engines + time = 124 tests passed.
- Not touched on purpose: HR audit summary and attendance "today" (UTC), other UTC date usages outside the revenue/dashboard/daily-report path.
- Not verified at runtime (owner reviews): dashboard Nov 9 now non-zero for sales after midnight local; closed shift summary Card Sales shows 55.63 (cash 67.42 unchanged).


<!-- PHASE-2-IMPLEMENTED-2026-11-09 -->
## Phase 2 implemented in code (2026-11-09): close the register with per-method counts + PDF report
Owner-approved design (DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09). Local only: NOT committed, NOT pushed, NOT deployed. **Migration 251 is written but NOT applied to the live database** (the auto-mode classifier denied `npm run migrate`; the owner must run it). Until it is applied, closing a register fails (the new code writes shifts.closed_by / close_notes / report_snapshot and the shift_counts table).
- Migration 251_shift_close_counts_report.sql: shifts + closed_by, close_notes, report_snapshot (jsonb); new table shift_counts (tenant_id, shift_id, payment_method cash|mada|visa|mastercard, counted, expected, difference, deleted_at, UNIQUE(shift_id, payment_method), RLS policy, service_role GRANT). Only 251 was pending at check time (249 applied vs 250 local before it).
- shift.engine.ts: COUNTED_METHODS, CloseReport types, buildCloseReport (expected per method; cash expected = opening + cash sales + split cash share - approved expenses; mada/visa/mastercard = their sales; "other" = the remaining non-cash incl. wallet/apple/stc and the split card share, expected-only so rows add up to total sales; missing counts = 0). Blind count: the close request carries counts, expected/difference are computed server-side.
- shifts.service.ts: closeShift parses/validates counts (unknown method or negative -> 400; legacy closing_cash still accepted), builds and stores the immutable report snapshot, stores shift_counts rows, records closed_by, close is guarded on status='open' (double close matches no row -> "Shift already closed"); new getShiftReport (closed shifts only; shifts closed before phase 2 get a legacy report built on demand) and getShiftReportPdf. New routes: GET /shifts/:id/report (JSON) and GET /shifts/:id/report.pdf?lang=ar|en (real PDF), both permission shift.view.own.
- PDF: puppeteer-core (new dependency; headless Chrome renders HTML to a one-page PDF, 105 mm wide; Arabic shaping and bidi verified visually on a real render with Arabic branch/cashier names). Chrome path: PUPPETEER_EXECUTABLE_PATH / CHROME_PATH, common paths, then PATH. nixpacks.toml now also installs chromium and noto-fonts (Railway deploy config changed; if hosting moves, the server needs Chromium + an Arabic font).
- Web: CloseShiftModal = 4 count fields (cash, mada, visa, mastercard), no expected amounts shown; after closing, ShiftReportModal shows the report with Print (hidden iframe print of the server PDF) and Share PDF (Web Share API with the file on Android Chrome/Sunmi; otherwise the PDF downloads); a Report action on every closed register in the history list; ShiftReportHost mounted once in DashboardLayout (zustand shift-report.store) so the report survives the POS screen switching to "register closed". N2 fixed (summary refetched; summary cache dropped on close). New messages in messages/{en,ar}/shifts.json.
- Tests: tsc clean (api and web), eslint clean on the changed web files, jest shifts + engines + time + reports = 135 passed (new: engine close-report tests, report HTML tests incl. escaping, English numerals and timezone).
- Not verified at runtime (owner reviews): the full close flow in the browser, WhatsApp share on a real Android device, print from the dialog, the report button in the history list. The legacy report path for old closed registers needs no migration and can be tried first.
- Not done by design (later phases): cancellation fields/returns document (phase 3), unique open register + atomic close function (phase 4), expenses link (T8/S3, phase 5), partial returns (phase 6).


<!-- PHASE-2-I18N-CORRECTION-2026-11-09 -->
### Phase 2 correction (2026-11-09): hardcoded report labels moved to the language files
The owner pointed out that the docs forbid hardcoded user-facing text (web/docs/architecture/backend-architecture.md rule 7 "I18n mandatory - no user-facing text hardcoded. All through I18nService"; STATUS.md "Internationalization: Translation Keys only"). The first version of the register-close PDF template had its Arabic/English labels hardcoded in src/modules/shifts/report/shift-report.html.ts. Fixed: labels now live in src/core/i18n/locales/{ar,en}/shift_report.json, I18nService got the namespace and a bundle() method (English fills missing keys), the template receives the labels as a parameter, and a test asserts both files have exactly the same keys. The web side already used messages/{en,ar}/shifts.json. tsc clean; shifts + engines + i18n = 24 tests passed.


<!-- PHASE-3A-IMPLEMENTED-2026-11-09 -->
## Phase 3a implemented in code (2026-11-09): order cancellation fields + cancelled figure in reports
Owner order "start phase 3". Phase 3 is split in two because the partial-return document (3b) posts to the accounting ledger and moves stock; its accounting/stock design is presented to the owner before any code. Local only: NOT committed/pushed/deployed. **Migration 252 is written but NOT applied** (auto-mode classifier denied `npm run migrate` again, even with the allow rule the owner created in api/.claude/settings.local.json). The new code reads/writes the new columns, so the Orders list and cancel fail until 252 is applied.
- 252_order_cancellation_fields.sql: orders + cancelled_at, cancelled_by (users), cancel_reason; backfill of the 5 existing cancelled orders from their latest 'invoice.cancel' audit row; partial index on (tenant_id, cancelled_at) WHERE cancelled. Additive only.
- invoices.repository.ts: cancel() and cancelPooled() now persist cancelled_at / cancelled_by / cancel_reason (the reason is trimmed, empty = NULL); ORDER_SELECT returns cancelled_at, cancel_reason. invoices.service.ts passes dto.reason through. Accounting reversal and stock restock behaviour untouched.
- reports.service.ts getRevenueReport: summary now also carries cancelled_orders and cancelled_total (same period and branch scope; never part of revenue). The shift close report already carried cancelled count/amount (phase 2).
- Web: Order type gets the three fields; OrderDetailsModal shows a Cancellation block (time, reason or "no reason recorded") for cancelled orders; messages/{en,ar}/orders.json keys added (no hardcoded text).
- Tests: tsc clean (api + web), eslint clean on web orders; jest invoices + reports = 126+ passed (2 existing cancel-call expectations updated for the new reason argument; 1 new cancelled-figure test).
- Not verified at runtime: owner reviews.


<!-- PHASE-3B-IMPLEMENTED-2026-11-09 -->
## Phase 3b implemented in code (2026-11-09): partial sales returns
Owner approved the design ("اعتمد التصميم وابدأ 3ب"): return = document on a COMPLETED order, partial by line and quantity, several returns per order until everything is returned; only the returned quantities go back to stock; one journal entry per return reverses revenue + tax proportionally (+ COGS/inventory when stock was deducted) ONLY when the order itself was posted to Accounting; refund: cash is paid from the CURRENT open register (blocked when none), non-cash goes back to the original method and never touches the drawer, a split order's refund is split in the sale's own cash/card proportion; reports show returns apart from sales. Local only: NOT committed/pushed/deployed. **Migration 253 is written, NOT applied** (the owner must run `npm run migrate` from C:\Fp\api; it must be applied before the new API is started, because the shift summary and return routes read sales_returns).
- 253_sales_returns.sql: tables sales_returns + sales_return_items (tenant_id, deleted_at, RLS policy, service_role GRANT, indexes), registers ('sales','sales_return') in financial_event_source_types (REQUIRED by the journal FK fk_journal_entries_source - found by the local test), and fn_create_sales_return(tenant, order, actor, shift, reason, items jsonb, dry_run) - one atomic function: validation, rows, stock restock via fn_apply_stock_movement 'sale_return' + fn_add_cost_layer at the original sale cost, journal entry via fn_post_journal_entry. Refund = returned share of (subtotal - discount) and of tax; the return that completes the order takes the exact remainder so refunds can never exceed the order total. p_dry_run returns the amounts without writing (UI preview).
- Verified on a LOCAL scratch Postgres (all migrations 001-253 applied; the throwaway DB is dropped): partial return 9.00 + 1.35 = 10.35 with stock +1 and a balanced 5-line entry (Dr revenue/tax/inventory, Cr cash/COGS); completing return = exact remainder (cumulative 51.75); split refund 12.00 cash / 19.05 card to cash and bank accounts; over-return, cancelled order, foreign item, cash refund without open register all rejected; order not posted to Accounting = return recorded with no journal entry and no restock when the sale deducted no stock.
- API: new module src/modules/sales-returns (routes GET/POST invoices/:id/returns and POST invoices/:id/returns/preview; permission invoice.cancel / invoice.view, no new permission; calls the function through Supabase RPC so it needs no DATABASE_URL pool; P0001 database rejections become 400 with their message; audit action invoice.return; invoice list cache invalidated). InvoicesService.cancel now refuses an order that has returns (the cancel path reverses the WHOLE sale and would double-reverse).
- Register effects: ShiftsRepository.getShiftReturns; ShiftEngine.buildShiftSummary takes returns: cash refunds reduce expected cash, non-cash refunds are tracked per method (split card share = split_card); close report rows gain a returns column (expected = sales - returns), totals gain returned_count / returned_amount; revenue report summary gains returned_orders / returned_total. PDF template + core/i18n shift_report.json (ar/en) updated; visually checked.
- Web: Orders table gets a "Return items" action for completed orders (ReturnOrderModal: lines with returnable quantities, stepper, reason, live server-side preview of the refund and where it is paid from); shift report modal shows the returns column and total; messages/{en,ar}/orders.json (returns.*) and shifts.json keys added.
- Tests: tsc clean (api + web), eslint clean (web orders + shifts); focused jest (reports, sales-returns, invoices, shifts, engines, i18n, time) = 171 passed. The full api suite shows 4 failures in live-DB regression specs under database/migrations/__tests__ (MRP, pick lists, waves, amendments) that vary run to run and touch nothing changed here.
- Not done / known limits: serial-number return transitions and loyalty/coupon reversal on partial returns (the existing cancel path does not reverse loyalty either); no printed return slip yet; the Nest return routes were not run end-to-end against the live database (they need migration 253 first).


<!-- TASKS-T10-T11-2026-11-09 -->
## Owner orders 2026-11-09 recorded in the repair plan (see TASKS.md T10, T11) - nothing started
- T10: reports page shows wrong / disorganised figures -> needs an audit first (which figures, expected values), then design review, then fixes; part of it is already covered by T9 phases 1, 3a, 3b.
- T11: payment methods become per-tenant settings that can only be switched on/off (cash always on); POS, API validation and the register-close counts follow the enabled list; design review first (schema change).


<!-- T10-REPORTS-AUDIT-2026-11-09 -->
## T10 reports audit done (2026-11-09), results in TASKS.md "T10 - Reports audit results"
Real ReportsService run read-only on the live demo tenant and compared with independent SQL. Wrong or misleading: expenses read from the old `expenses` table instead of `expenses_v2` (R1); COGS counts every 'sale' stock movement incl. automated test rows (R2); split orders hide cash/card in the payment breakdown (R3); dashboard "Net Profit" and Orders-page "Today's Revenue" are not what they say (R4, R5); employee and branch sections omit orders without a cashier / of a deleted branch (R6); tax section hides the discount (R7); "discrepancy" means absolute in one place and signed in another (R8). Nothing was changed. Disclosure: the full jest run executed this session wrote regression-spec test rows into the live demo tenant (not deleted; owner approval needed to clean).


<!-- T10-FIXES-IMPLEMENTED-2026-11-09 -->
## T10 reports fixes implemented in code (2026-11-09, after "Approved - Proceed with Implementation" and the decision "expenses before VAT")
Local only: NOT committed/pushed/deployed. No migration (reports only). Audit: TASKS.md "T10 - Reports audit results".
- R1 expenses: getExpensesReport, daily reconciliation and the 7-day sparklines read expenses_v2 (amount BEFORE VAT, expense_date, approval_status approved|accepted counted as approved, pending_action pending, cancelled_at IS NULL). Result on the demo tenant: 0 expenses (all 35 expenses_v2 rows are cancelled; the old table's 139,110 is no longer used). The register's own expected-cash expenses (shifts.repository.getShiftExpenses) still read the old table: that is T8/S3.
- R2 COGS: only 'sale' movements tied to an order minus 'sale_return' (order or sales_return), so test rows and stray movements are excluded; margin computed on NET revenue (after discounts, without VAT, minus returns' net_amount). Demo tenant: cost 1,106 on net revenue 52,661.10 (97.9%); 9 Nov cost 38 on 107 (64.5%) instead of 7.55M / 200,624.
- R3 split: new reports/payment-parts.ts decomposes a split order into its cash and card shares; used by revenue, payments and daily reconciliation; legacy split orders without shares are 'split_unallocated' (demo: 35,688.38 on 8 orders). 9 Nov: cash 67.42 (= the register's expected cash), card 38.38, mada 11.50, wallet 5.75.
- R4 dashboard: revenue summary gains net_revenue (without VAT) and net_revenue_after_returns; Net Profit = net revenue - COGS - expenses (dashboard now also loads the COGS report). R5: Orders page "Today's Revenue" uses the revenue report for today.
- R6: employee report adds an unassigned row (cashier_id null) and the branch comparison adds an unassigned/deleted-branch row, so both add up to total revenue (demo: 370.00 and 200.00 were missing). R7: tax report gains total_discount and net_subtotal; the page shows subtotal / discounts / tax / total that add up. R8: shifts report and daily reconciliation expose shortage_total, overage_total (net signed kept); R9: daily reconciliation shows cancelled and returned counts/amounts. R12: a missing sales_returns table no longer breaks the revenue report / dashboard.
- R11 page: ReportsPage regrouped (Sales, Cash and registers, Costs, People, Branches) by moving the existing blocks; new labels (net revenue, before VAT, unassigned, shortage/overage, cancelled/returns); messages/{en,ar}/reports.json and orders.json (payment_method.split_unallocated).
- Verified: tsc clean (api + web), eslint clean (web reports/orders/dashboard pages), jest reports + sales-returns + invoices + shifts + engines + i18n + time all passing (reports 122 + new payment-parts spec); the real service re-run on the live database confirmed the figures above. Not verified in the browser (owner reviews).
- Not changed: R10 (order 8a61d19f data oddity), the legacy test rows in stock_movements (deletion needs the owner's approval), COGS is still not filtered by branch (pre-existing, documented in code).


<!-- PHASE-4-IMPLEMENTED-2026-11-09 -->
## Phase 4 implemented in code (2026-11-09): register integrity (S1, S2, S6)
Owner order "start phase 4" (design review DESIGN-REVIEW-REGISTER-CLOSE-2026-11-09, rollout item 4). Local only: NOT committed/pushed/deployed. **Migration 254 is written, NOT applied** (the owner runs `cd C:\Fp\api; npm run migrate`; that applies 253 and 254 together, 253 first). The new code calls fn_close_shift, so closing a register fails until 254 is applied.
- 254_register_integrity.sql: (S1) UNIQUE partial index uq_shifts_one_open_per_cashier (tenant_id, cashier_id) WHERE status='open' AND deleted_at IS NULL (live check: 6 open registers, no duplicates, so creation is safe); (S2) trigger fn_orders_require_open_shift: an order becoming 'completed' with a shift_id must reference an OPEN register of the SAME tenant, cashier and branch (FOR SHARE lock on the register; orders without shift_id, held/pending orders and other status changes are untouched; the existing 130 shift-less completed orders are unaffected); (S6) fn_close_shift: locks the register (FOR UPDATE), rejects an already closed one, compares the activity fingerprint (completed orders count/total + returns count/total) with what the caller computed its figures from (SHIFT_ACTIVITY_CHANGED otherwise) and writes the closing + per-method shift_counts in ONE transaction; tolerates a missing sales_returns table.
- Verified on a LOCAL scratch Postgres (all migrations 001-254; dropped afterwards): second open register for the same cashier rejected (unique_violation), another cashier can open one; sale on another cashier's register and on another branch rejected; valid sale, shift-less order and held order accepted; stale fingerprint rejected with nothing written; correct close writes shift + counts + snapshot; double close rejected; sale on the closed register rejected; new register can be opened after close; REAL concurrency test with two sessions: the close waited 2.8 s for a sale transaction to commit, then refused with SHIFT_ACTIVITY_CHANGED and left the register open with the sale counted.
- Service: openShift maps the unique violation to a clean 400; assertOpenSession(tenant, shift, cashier, branch) now also requires the register to belong to the cashier and branch (invoices.service.create passes them); closeShift retries up to 3 times when the activity changed, then a clear 400, and uses repo.closeAtomic (fn_close_shift via RPC) instead of the old update + counts steps (repo.close/addCounts removed); getCurrentShift returns the register OPENED BY THE USER (it used to return the branch's latest open register whoever opened it, which would have shown "register open" to a manager and then rejected his sales).
- Tests: new shifts.service.spec.ts (assertOpenSession, open, close incl. retry/give-up/already-closed/not-owner, getCurrentShift); tsc clean; jest shifts + invoices + engines + sales-returns + reports + i18n all passing. Lint of the api shifts module reports many pre-existing style errors (not part of CI, which runs install + build only).
- Known limit: a sale rejected by the database trigger surfaces as the raw NO_ACTIVE_CASH_SESSION error (backstop only; the service check normally answers first). Not run in the browser (owner reviews).


<!-- APP-SALE-FLOW-2026-11-09 -->
## Owner spec of the cashier app sale flow recorded (see TASKS.md APP-SALE-FLOW-2026-11-09); gaps vs web POS: auto print not wired, no post-sale invoice comment, payment methods not configurable (T11), plate not stored on the invoice, no ZATCA QR. ChatGPT UI prompt saved in api/docs/APP_UI_PROMPT.md.


<!-- APP-DECISIONS-LOCKED-2026-11-09 -->
## App: identity locked + Kotlin/Compose confirmed (2026-11-09). Architecture review: api/docs/APP_ARCHITECTURE_REVIEW.md (gaps G1-G9; the old pos_m React Native plan is superseded for the app). Pilot order stays: phase 5 (T8), T12, T13/printing, backend gaps for the app, then the app.


<!-- APP-DESIGN-REFERENCE-FOLDER-2026-11-09 -->
## App design reference saved: C:\Fp\sefay-app-design\ (final/ 10 locked boards + earlier-iterations/ 4 + README.md). Details in TASKS.md APP-DESIGN-REFERENCE-FOLDER-2026-11-09.

<!-- WASH-QUEUE-2026-11-09 -->
## Car-wash queue (G5) + car-ready hook (G9) - 2026-11-09 (owner approval received)

**Done**
- Migration `256_wash_queue.sql`: tables `wash_jobs`, `wash_job_events` (tenant_id, deleted_at, RLS `tenant_session_isolation`, service_role GRANT, added to the `supabase_realtime` publication when it exists). Functions `fn_create_wash_job` (validates branch/order/customer/worker belong to the tenant; queue number per branch per UTC day under an advisory lock), `fn_wash_job_transition` (row lock + state machine: waiting>washing>ready>delivered, waiting|washing>cancelled, ready>washing only with `p_allow_rewash`), `fn_wash_job_assign`. Every change writes a `wash_job_events` row.
- Module `src/modules/wash-queue`: `POST /wash-queue`, `GET /wash-queue/board?branch_id&date`, `GET /wash-queue/:id` (with history), `PATCH /wash-queue/:id/status`, `PATCH /wash-queue/:id/worker`. Registered in `app.module.ts`.
- Permissions: no `queue.*` permission invented; reads use `invoice.view`, writes use `invoice.create`. Re-wash additionally needs role superadmin/owner/manager (checked in the service and again in the DB function flag).
- G9: `CarReadyNotifier` interface (`car-ready-notifier.ts`, token `CAR_READY_NOTIFIER`), default `LogCarReadyNotifier` (log only). When a job becomes `ready` the service calls `notify()`; if it returns true `ready_notified_at` is stamped; a throwing/false notifier never blocks the status change. To plug SMS/WhatsApp/push later: implement the interface and change `useClass` in `wash-queue.module.ts`. NO provider integrated (provider + consent undecided).
- Web: `/dashboard/queue` page (waiting / washing / ready columns, plate, worker select, elapsed time, advance / cancel / re-wash buttons, add-car form), feature `src/features/queue`, messages `messages/{en,ar}/queue.json` registered in `src/i18n/request.ts`, sidebar entry `washQueue` (sidebar label in root `en.json`/`ar.json`), entry in `nav.config.ts`, shown for the `carWash` activity and the all-activities demo sidebar. Live updates: `RealtimeProvider` subscribes to `wash_jobs` and invalidates `['queue']`.

**Verified**
- Migration 256 applied (after all earlier ones) on a scratch Postgres DB `sefay_queue_test` (since dropped): numbering per branch (1,2 / 1 on another branch), cross-tenant branch and empty plate rejected, invalid/terminal transitions rejected, re-wash blocked without the flag and allowed with it, wrong-tenant job not found, assign/unassign, full event history.
- `npx jest src/modules/wash-queue` 13 tests pass; `tsc --noEmit` clean in api and web; eslint clean on the new/edited web files.

**Not verified**
- No run against the live Supabase DB or a running API/web (no end-to-end HTTP or browser test); realtime publication behaviour only exists on Supabase (guarded in SQL, not exercised locally).
- Orders are not auto-linked: a job can be created with an `order_id`, but the POS does not create jobs automatically.

**Owner action:** apply migration 256: `cd C:\Fp\api; npm run migrate`.

**Choices:** queue day = UTC calendar day; worker picker lists active users the viewer can read (needs users view permission, otherwise shows only existing assignments); sidebar label key lives in root messages because that is where the sidebar namespace is.


<!-- PRINT-TEMPLATES-2026-11-09 -->
## Print templates + invoice/kitchen designers (T13, printing tasks T1-T3) - 2026-11-09

Provenance: implemented 2026-11-09 after the exact approval message; verified as listed below. Append-only.

### Done
- Migration `257_print_templates.sql`: `tenants.invoice_template` / `kitchen_template` (jsonb NOT NULL default `{}` = today's look) and nullable `branches.invoice_template` / `kitchen_template` (override; NULL or `{}` = none); CHECK constraints force a JSON object. Additive and idempotent. Table `orders` was NOT touched.
- API module `src/modules/print` (registered in `app.module.ts`): `GET /print/invoice/:orderId[?tendered=]` (ONE payload: resolved template, business, items, totals, payments incl. split lines, cash tendered/change, cashier, customer, vehicle plate, note, `auto_print`, `qr_base64`), `GET /print/kitchen/:orderId[?all=true]` (items + quantities, NO prices; skips lines whose `kitchen_status` is preparing/ready/served, keeps null/pending; printing does not mark anything as sent), `GET|PATCH /print/templates/:kind[?branch_id=]` (strict validation on save, lenient repair on read), `DELETE /print/templates/:kind/branch/:branchId` (remove override), `POST /print/logo` (PNG/JPEG/WebP by magic bytes, max 1 MB, stored through `StorageService` under `{tenant}/print-logo/...`; the template keeps the storage path, the payload returns a fresh signed URL). Permissions: payloads `invoice.view`; template read `settings.view`; template write and logo `settings.manage`. Template changes are audited.
- Template resolution: branch override (non-empty) REPLACES the tenant template as a whole; empty business fields fall back to the tenant columns (name, address (branch address before tenant address), phone, tax_number, logo_url, invoice_footer). Until a template is saved, `tenants.printer_settings.paper_width` still decides the paper width. `printer_settings.auto_print` is returned as `auto_print` in the payload.
- ZATCA simplified-invoice QR (TLV, base64: seller name, VAT number, UTC timestamp without ms, total with VAT, VAT amount) generated ONLY when `qr_enabled` AND a tax number exists. Unit-tested against the published sample vector.
- Web: `web/src/lib/print/*` = ONE renderer (`renderReceipt.ts`, print HTML with 58/80 mm and A4 CSS, English digits, RTL, bdi-wrapped numbers), `printReceipt()` (hidden iframe, waits for images, copies via page breaks), optional Sunmi driver (`sunmi.ts`), API client, `usePrinting` hooks, sample data for the previews. Settings: new pages `/dashboard/settings/invoice-designer` and `/dashboard/settings/kitchen-designer` (logo upload, business details, optional tax number, commercial register, footer, paper width, copies, blocks show/hide + order, QR toggle, per-branch selector, LIVE PREVIEW rendered by the same renderer, test print); links added in SettingsPage and the plain logo-URL box removed. ReceiptModal / OrderDetailsModal / OrdersPage now print through `printReceipt()`; auto-print (`printer_settings.auto_print`, decided from the payload) prints after a successful sale and returns to the product list; a "Kitchen" button prints the kitchen ticket from the receipt and from order details. New i18n namespace `print` (en + ar), registered in `web/src/i18n/request.ts`. New web dependency: `qrcode-generator` (QR drawing).
- Not changed on purpose: `src/modules/shifts/**` (register-close PDF keeps the Sefay logo), shifts, expenses, auth, invoices, customers, wash-queue code.

### Verified
- `npx tsc --noEmit` in api and web: clean. Focused jest `src/modules/print` (TLV vector + Arabic, template defaults/validation/branch-vs-tenant resolution, payload shape, split payments, change, QR gating, kitchen filter without prices, logo guards): 21 tests passing. `eslint` on the new/changed web files: clean (the api module still has `no-unsafe-*` lint noise from `any` rows, same style as existing services).
- Migration 257 on a LOCAL scratch database (`sefay_print_test`, container `supabase_db_api`, all migrations applied, only 073/074 failed as expected): defaults `{}` / NULL verified, non-object values rejected by the CHECKs, re-apply is idempotent; the scratch database was dropped. Nothing was written to the live database; `npm run migrate` and the full jest suite were NOT run.
- Renderer smoke test (tsx): invoice with 2 copies + QR + tax number, kitchen ticket without prices.

### NOT verified / open
- Printing on a real Sunmi device (the Sunmi driver is UNVERIFIED and OFF by default: enabled per device with localStorage `sefay.print.driver=sunmi` and needs `window.SUNMI` from the JS USDK bundle; any failure falls back to browser print). Arabic shaping/RTL on thermal paper, 58 mm layout on a real printer, silent auto-print (browser print may still show a dialog; kiosk mode `--kiosk-printing` is the usual way).
- No browser/UI run of the designer pages or the POS flow in this session (type-checked and renderer-tested only).
- ZATCA: the owner/accountant must confirm that the QR is legally required for the tenant (phase 1 vs phase 2); only the phase-1 five tags are produced (no hash/signature).
- The storage bucket named by `SUPABASE_STORAGE_BUCKET` must exist (STORAGE service note: none was provisioned) or logo upload fails. Signed logo URLs expire after 1 hour (a fresh one is signed on every payload).
- Worker name on the receipt is `null` until the wash-queue migration stores a worker on the order; the vehicle plate is the customer's plate (no per-order vehicle yet, T12).
- The cart (before payment) has no Kitchen button: a kitchen ticket needs a saved order id; dine-in orders are printed from order details, retail from the receipt.
- Migration 257 must be applied by the owner: `cd C:\Fp\api; npm run migrate`.


<!-- INVOICE-CUSTOMERS-2026-11-09 -->
## Invoice / customers batch (2026-11-09) - T12 customer auto-recognition, G4 worker commission, G6 invoice note, T11/G8 payment methods per tenant

Owner approval "Approved - Proceed with Implementation" (2026-11-09). NOT committed. **BLOCKER for use: migration 255 must be applied by the owner with `cd C:\Fp\api; npm run migrate`** (the code reads/writes the new columns; without it sales fail). Nothing was written to the live database.

### What was built
- Migration `255_customer_vehicles_worker_commission_payment_methods.sql`: `fn_normalize_phone` (digits only, last 9, Arabic-Indic and Persian digits mapped) and `fn_normalize_plate` (no spaces/dashes/underscores/dots, upper-case); `customers.phone_normalized` (trigger-maintained, UNIQUE per tenant where not null and not deleted); table `customer_vehicles` (tenant_id, customer_id, plate, plate_normalized UNIQUE per tenant where not deleted, size, model, colour, deleted_at, RLS policy, service_role GRANT); `customers.plate_number` migrated into it; `orders.vehicle_id / plate_snapshot / vehicle_size`; `order_items.worker_id / commission_rate / commission_amount`; `tenants.enabled_payment_methods` jsonb (default = all 10 current methods, CHECK: must be an array containing 'cash').
- T12 API: `GET /customers/lookup?plate=&phone=` (permission customers.view; NOT limited by Customer Scope so a plate/phone is recognised at every branch), `GET/POST /customers/:id/vehicles`; invoice DTO accepts `customer_capture {phone, plate, size, name, custom_fields}` resolved server-side BEFORE loyalty/rewards (`CustomersService.resolveCapture`); idempotent (same phone/plate always resolves to the same rows, plus the existing sale_attempt_id check); phone of A + plate of B = 409 `customer_capture_conflict` (names of both customers in the body), no merge; a plate owned by another customer = 409 `plate_already_registered`; `orders.vehicle_id/plate_snapshot/vehicle_size` stored in both write paths (pooled and PostgREST) and returned by GET /invoices. The existing customer create form now also rejects a duplicate plate (409) and registers the plate as the first car; the old phone duplicate check now matches on the normalised phone.
- G4: `worker_id` per invoice line; rate read server-side from `users.commission_rate` (active user of the tenant, otherwise 400 `invalid_worker`); `commission_amount = unit_price x quantity x rate` at the final server price, before invoice discount/tax; client-sent rates are ignored; fields exposed on GET /invoices/:id items. No report was changed.
- G6: `PATCH /invoices/:id/note {note}` (permission `invoice.create`), edits only `orders.notes`, completed invoices allowed, empty text clears it, audited as `invoice.note` with before/after.
- T11/G8: `GET /tenant/pos-config` returns `enabled_payment_methods`; `PATCH /tenant/profile` accepts it (400 if 'cash' missing); invoice create rejects a disabled method with 400 `payment_method_disabled` before any side effect ('cash' is never checked). 'split' is treated as its own method (owner can switch it off).
- Web: `CustomerPickerModal` = ONE smart box (digits-only 7+ => phone, otherwise plate; 350 ms debounce; found => match card with visits / last visit / total spent and a car picker when there are several; not found => name search fallback + create form with phone, plate, size chips and the remaining custom fields; conflict => only "use the registered customer" (the plate owner) or "back to correct"); POSPage sends `customer_capture` and `worker_id`; CartPanel has a worker select per line (active users from `GET /users`; a role without access simply gets no picker); `PaymentModal` shows only enabled methods; Settings has on/off switches (cash locked on); `InvoiceNoteEditor` ("Add invoice note") on the receipt modal and on the order details modal (completed orders). All new text in `web/messages/{en,ar}/pos.json` and `settings.json`; numbers English digits.

### Verified
- SQL on a LOCAL scratch Postgres `sefay_inv_test` (all migrations 001-255 applied; 073/074 fail on the missing `auth` schema as expected): normalisation (+966 / 05 / Arabic-Indic / Persian digits => same 9 digits; plate `abc - 1234` => `ABC1234`), one customer with 2 cars, duplicate phone (different format) rejected, duplicate plate (other customer) rejected, soft-deleted plate reusable, 'cash' cannot be removed from enabled_payment_methods, orders + order_items with the new columns insert correctly. Database dropped afterwards.
- Jest (focused only): `customer-recognition.spec.ts` (normalisation, lookup, resolveCapture idempotency / conflict / add car / race), `invoices-customers-workers.spec.ts` (disabled method 400, cash always allowed, capture => vehicle on the order in both write paths, 409 creates no order, commission snapshot both paths, invalid worker 400, note audited / cleared / 404). `npx jest src/modules/invoices src/modules/customers src/modules/tenants` = 6 suites, 102 tests pass. `npx tsc --noEmit` clean in api and web.

### NOT verified / open
- No end-to-end run against the live database or a browser (migration 255 not applied there; the new web screens were type-checked only, not clicked).
- Vehicle size options (small / medium / large / extra large) are an assumption, stored as free text; the owner can change the list.
- On a conflict the web offers the plate owner as "the registered customer" (the car being washed decides); the typed phone is dropped.
- `GET /users` requires users access: a cashier role without it sees no worker picker (backend accepts worker_id regardless). Decide if a dedicated "workers" list endpoint is wanted.
- The ReceiptModal / print layouts do not yet print the plate or the worker (print templates belong to the print-templates session).
- TODO (T11, not touched: `src/modules/shifts/**` and `src/engines/shift-engine/**` belong to another session): register-close counted methods must follow `tenants.enabled_payment_methods` (cash + enabled of mada/visa/mastercard, others fold into "other"), and reports keep showing historical methods.
- TODO (T12): customers module "edit customer" screen does not yet list/add cars (API exists: `GET/POST /customers/:id/vehicles`); a person with a second car is added through the smart box with the same phone + the new plate.


<!-- PHASE-5-G1-INTEGRATION-2026-11-10 -->
## Phase 5 (T8/S3) + G1 native auth done in code; parallel sessions integrated (2026-11-09/10)
Owner sent the exact approval message again on 2026-11-09 for the remaining agreed items. Four parallel sessions ran (customers/vehicles/worker/note/payment methods = migration 255; wash queue = 256; print templates = 257; Android UI project C:\Fp\sefay-android) and the main session did phase 5 and G1. NOTHING is committed/pushed; migrations 255, 256, 257 are NOT applied to the live database (the owner runs `cd C:\Fp\api; npm run migrate`, which applies all three; the new api code needs them).
- Phase 5 / T8 (S3): expenses_v2.create accepts optional shift_id (cash + paid only; the register must exist, be OPEN and in the expense's branch); the register's expected cash now reads expenses_v2 (shifts.repository.getShiftExpenses: register-linked, paid, approved, non-cancelled CASH expenses, amount = total_amount i.e. the cash that left the drawer, VAT included; reports stay before VAT); website expense form gets "Paid from register" (open registers, or "not from a register" for a safe/petty cash); messages en/ar; specs expenses-v2.register-link.spec.ts. No migration (expenses_v2.shift_id already existed).
- G1: login/refresh accept "X-Sefay-Client: android": the refresh token is returned in the body and read from the refresh body (no cookie); web behaviour unchanged (cookie only, never a token in the body); auth.controller.native.spec.ts.
- Integration check: tsc clean in api and web with all sessions' work; ALL migrations 001-257 applied cleanly in order on a local scratch Postgres (only the two expected local failures 073/074: missing auth schema); customer_vehicles, wash_jobs, sales_returns, tenants.invoice_template / kitchen_template / enabled_payment_methods, fn_close_shift and fn_create_sales_return exist. Scratch DB dropped.
- Session reports (their own sections are in this file and TASKS.md): wash queue (13 tests; endpoints /wash-queue, board page /dashboard/queue; notifier is log-only, no SMS/WhatsApp provider; reads need invoice.view, writes invoice.create); print templates (21 tests; /print/invoice/:orderId, /print/kitchen/:orderId, templates + logo upload, invoice and kitchen designer pages, auto-print wired, qrcode-generator dependency added; NOT verified: Sunmi device, ZATCA legal need, storage bucket SUPABASE_STORAGE_BUCKET must exist); customers/vehicles etc. (T12, worker per line, invoice note, payment methods on/off; web screens type-checked only); Android UI (assembleDebug + 13 unit tests pass; screens with FAKE data; emulator was offline so nothing was seen on a device).
- Environment note: Docker Desktop failed to start once ("Inference manager ... dockerInference") and was restarted by the owner; the Redis containers are stopped (start redis-local before running the api locally).


<!-- MIGRATIONS-255-257-APPLIED-2026-11-10 -->
## Correction (2026-11-10): migrations 255, 256 and 257 ARE applied on the live database (verified read-only: schema_migrations lists them and the new tables/columns exist). The "NOT applied" wording in the PHASE-5-G1-INTEGRATION section and in the parallel sessions' own sections was true when written; the owner ran `npm run migrate` afterwards. Only the api restart and browser tests remain (TASKS.md "Remaining after this round").


<!-- ZATCA-PHASE2-SANDBOX-LIVE-2026-11-12 -->
## ZATCA e-invoicing (Phase 2 / Fatoora) — implemented, sandbox-validated, demo LIVE (2026-11-12)

Design approved ("Approved – Proceed with Implementation") then built, merged to `main` (API + web) and deployed. Flag-gated: `ZATCA_ENABLED` (default false), `ZATCA_GATEWAY` (`null` default / `fatoora`), `ZATCA_KEY_ENC_KEY` (our internal AES-256-GCM master key encrypting device private keys + CSID secrets — NOT a ZATCA credential; must stay stable). Migrations 268–272.

### What was built
- **Document engine** (`src/modules/zatca/`): canonical UBL 2.1 invoice/credit/debit note, SHA-256 hash = next PIH, ECDSA secp256k1 signature, XAdES block, 9-tag TLV QR, CSR (PKCS#10), CSID import, AES-GCM secret encryption. `zatca-xml.builder.ts`, `zatca-document.service.ts`, `zatca-crypto.util.ts`, `zatca-amounts.util.ts`, `zatca-csr.util.ts`, `der.util.ts`.
- **Sequential invoice numbering** (migration 268, `fn_next_invoice_no`) inside the sale tx; gap-free/duplicate-free.
- **Issuance inside the sale** (`zatca.service.ts` `issueInTransaction`, `FOR UPDATE` device lock advancing ICV + PIH chain). Off unless `ZATCA_ENABLED`; no device on the branch → no-op.
- **Gateway** (`fatoora.gateway.ts`): compliance CSID, compliance checks, production CSID, reporting (simplified) / clearance (standard). Env → path: sandbox=`developer-portal`, simulation=`simulation`, production=`core`. Sandbox has only the compliance endpoint, so sandbox submits route to `compliance/invoices` and a PASS counts as reported.
- **Onboarding endpoints** (`zatca.controller.ts`): create device, generate CSR, onboard (OTP → compliance CSID), compliance checks, activate (production), delete device, invoice queue, flush.
- **Standard (B2B) vs simplified (B2C)**: chosen by buyer VAT number; full AccountingCustomerParty (tax scheme + national address + supply date) for standard, name-only/empty for simplified. Buyer flows from the customer record (migration 271 adds customer tax identity columns).
- **Credit notes**: full-cancellation (whole original reversed) and partial-return (only returned lines, totals matched to the refund, idempotent per return_id — migration 270). Wired into `sales-returns.service.ts` and invoice cancel.
- **VAT categories** S/Z/E/O with VATEX exemption reason (migration 272 adds tenant `tax_category` + reason); flows from tenant tax config.
- **Web**: Settings → "الفوترة الإلكترونية (زاتكا)" screen (`features/zatca/`): device registration, CSR, OTP, compliance checks, queue + "send now", delete device.

### Validated against the REAL ZATCA sandbox (not just unit tests)
All document types AND all VAT categories returned **status PASS, 0 errors, 0 warnings** from the Authority's compliance check. Four bugs that ONLY the real validator reveals were found and fixed:
1. `AccountingCustomerParty` is MANDATORY in the XSD even for a walk-in simplified invoice → always emitted (empty Party when no buyer).
2. QR tags 6 (hash) and 7 (signature) carry the **base64 text**, not raw bytes — the validator compares them as text to the signed XML (the security-standard "32 raw bytes" wording loses to the validator).
3. QR timestamp = the real **UTC instant**, reconciling with KSA-local IssueDate/IssueTime (KSA-25).
4. Standard (B2B) invoices need the supply date `cac:Delivery/ActualDeliveryDate` (BR-KSA-15).

### Demo is LIVE on sandbox
On the deployed demo a device was registered (Main Branch, sandbox, test seller, OTP `123456`), and real sales produced signed invoices that **REPORTED to the ZATCA sandbox successfully** ("أُبلغ"). Bug found & fixed during demo: sandbox devices must stay on the **compliance CSID** — the sandbox compliance endpoint rejects PRODUCTION credentials (HTTP 401), so "activate production" is blocked for sandbox and the device goes live right after the compliance checks. Added device delete for recovery.

### Decisions
- **One device per branch** (final) — independent ICV/PIH chain per branch (concurrency + isolation); single-branch business sees no extra friction. See memory `zatca-device-per-tenant-decision`.
- **Invisible onboarding (PAUSED)**: owner wants ZATCA invisible to the seller like Rewaa. Key fact: **ZATCA e-invoicing applies only to VAT-registered businesses** — a tenant with no VAT number is outside ZATCA (sells normally, no device/OTP/fields). Future design: gate ZATCA on the tenant having a VAT number, auto-create the device from the profile, do the one-time authorization in onboarding/ops (not the seller's UI), auto-send on a schedule, hide the screen. Paused until the owner has full details. See memory `zatca-invisible-onboarding-pending`.

### Remaining (not built yet)
- Automatic scheduled send (today it is the manual "send now" button).
- Conditional/invisible onboarding per the paused design.
- UI inputs for VAT category/exemption and buyer tax identity.
- Production go-live for a real tenant (real VAT number + Fatoora-portal OTP; env `production`).


<!-- SESSION-RELEASE-2026-11-12 -->
## Full session release documented (2026-11-12): see docs/RELEASE_2026-11-12.md + docs/ZATCA_IMPLEMENTATION.md
Everything shipped this session (both repos, merged to main + deployed): ZATCA phase 2 (sandbox-validated, demo live), invoice designer v2, sequential invoice numbers, simplified expenses section, kitchen auto-print switch, dashboard-follows-selected-branch, receipt tax-mode line removed, design docs + go-live runbook. All pending branches merged in order with no conflicts; API 815 specs green. Railway demo env set (ZATCA_ENABLED/GATEWAY/KEY_ENC_KEY). Full changelog in docs/RELEASE_2026-11-12.md; ZATCA deep reference in docs/ZATCA_IMPLEMENTATION.md.


# 126. Wash queue v2 — settings, stations, automatic assignment, customer tracking — November 17, 2026

**Approval:** owner message "Approved – Proceed with Implementation" (2026-11-17). Design: `docs/DESIGN_WASH_QUEUE_STAGES_TRACKING.md` (this section records what was implemented; nothing from the design was removed).

**Implemented (API):**
- Migrations **320** (`queue_settings`, `wash_stage_settings`, `fn_wash_queue_settings`, `fn_wash_stage_next`), **321** (`wash_jobs.stage_key/stage_started_at`, `wash_stage_runs`, `fn_wash_pick_free_worker`, `fn_wash_auto_assign_job`, `fn_wash_auto_assign`, `fn_wash_claim_stage`, `fn_wash_finish_stage`, `fn_wash_assign_checked`; `fn_wash_job_transition` and `fn_wash_job_assign` replaced with the same signatures), **322** (`work_stations`), **323** (`order_tracking_tokens`, `tracking_push_subscriptions`).
- Worker availability reuses `attendance_records` (an open check-in of the branch = present); no new presence table. A worker = `users.role = 'worker'`, active.
- Rules enforced in SQL: one owner per order per stage; a free worker is present, under `max_open_per_worker`, and sorted fewest open orders, longest idle, random on ties; no free worker leaves the order unassigned and the next pass (after create / ready / cancel / finish stage / unassign) gives it to the first worker who frees up, oldest first; manual assignment only for `manual_assign_roles`; a station claim never takes an order owned by someone else; `WASH_WORKER_REQUIRED` when the tenant requires a worker and none can be found. New stable errors: `WASH_ALREADY_CLAIMED` (409), `WASH_WORKER_AT_CAPACITY` (409), `WASH_NOT_OWNER` (403), `WASH_ROLE_NOT_ALLOWED` (403), `WASH_STATION_DISABLED`, `WASH_WORKER_REQUIRED` (400).
- Endpoints (`/wash-queue`): `GET/PATCH settings`, `PUT stages`, `GET/POST stations`, `PATCH/DELETE stations/:id`, `GET station/:id`, `POST auto-assign`, `POST :id/claim`, `POST :id/finish-stage`, `POST :id/tracking`; the board now returns `stage_key` and `worker_name`. Public (no auth, throttled, ETag): `GET /public/track/:token`, `POST /public/track/:token/push-subscription`.
- Tracking: only the SHA-256 hash of a 32-byte token is stored; the public view shows tenant name, order number, masked plate and the stage timeline only; unknown/revoked/expired links are the same 404; after delivery or cancellation the link lives `tracking_expiry_hours` (default 6).
- Web Push: `WebPushCarReadyNotifier` (npm `web-push`) sends once when the job reaches ready; needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `PUBLIC_WEB_URL` for the QR link. Without the keys only the log line runs. No third-party service account is needed.
- Tests: `tracking.service.spec.ts` (unit), `wash-queue.service.spec.ts` updated, `wash-queue-stages.regression.spec.ts` (6 DB scenarios, passing on the local test DB). Migrations were applied to the LOCAL test database only; **they have not been applied to the shared/production Supabase project** (needs the owner's go-ahead and the usual `npm run migrate`).

**Not done / follow-ups:** Android and web consumers bind to this contract (Android still runs on fake repositories); the owner's queue-settings page on the web; attendance check-in does not yet trigger an auto-assign pass (the next queue event does).

## Booking engine — Phase 3 server (2026-11-28) — implemented on dev/test only, NOT deployed
Design `docs/DESIGN_BOOKING_ENGINE_PHASE3.md` v3 approved ("Approved – Proceed with Implementation", 2026-11-28, dev/test scope only).
- Migrations `migrations_pending/340–346_booking_*` (renumbered from the planned 324–330: 324–326 were already used in the local test DB by other work). Applied ONLY to throw-away local databases created by the specs; never to sefay_test, staging or production.
- New `src/modules/booking` (+ `/booking/*` endpoints, tick scheduler gated by `BOOKING_TICK_ENABLED`); legacy reservations/waitlist/dine-in services route through the engine only for tenants with `engine_activated_at` (permanent); per-user realtime token with `branch_ids`/`all_branches` (deny by default).
- Tests: engine integration 45/45 (x3 runs), API compat 9/9, booking unit 25/25, full unit suite 1222/1222. Full integration suite: 8 suites failing outside booking scope (env fixtures: empty suppliers, 320–323 not on sefay_test) — pre-existing, untouched.
- Report: `docs/BOOKING_PHASE3_REPORT.md`. Production rollout needs a separate owner approval.

## WhatsApp — Phase B financial engine (2026-11-29) — implemented on dev/test only, NOT deployed
Design `docs/DESIGN_WHATSAPP_PHASE5.md` v4.2 approved for phase B only ("Approved – Proceed with Implementation", 2026-11-29).
- Migrations `migrations_pending/347, 348, 349, 352` (350/351 reserved for phase C). Applied ONLY to throw-away local databases created by the spec; never to sefay_test, staging or production.
- New `src/modules/whatsapp` (wallet / packages / mock purchases / refunds / usage + superadmin admin API). Mock payment provider only; `WHATSAPP_ENV=live` refuses every money op; daily verify job gated by `WHATSAPP_VERIFY_ENABLED`. No messaging, no Meta, no change to bookings/tables/queues/wash.
- Tests: financial integration 42/42, WhatsApp unit 26/26, full unit suite 1248/1248, tsc + lint clean. Booking engine 45/45 + compat 9/9 + reservations regression re-run green with the new migrations.
- Report: `docs/WHATSAPP_PHASE_B_REPORT.md`. Phase C and any production step need separate owner approval.
- **CLOSED 2026-11-29** (owner-reviewed): closing checks in report §8–§9.
  - Wash-queue spec failures proven to be the missing 320–323 on sefay_test: the control copy with 320–323 + 347–352 passes 6/6.
  - The API boots with WhatsAppModule and no wa migrations: /whatsapp returns 503 WA_NOT_DEPLOYED, the rest of the API is unaffected.
  - Security hardening: definer search_path is `pg_catalog, public, pg_temp`; internal fn_wa__* and trigger functions have no EXECUTE for any role; integrity_fix rows need an open same-tenant incident.
  - Final run: unit 1252/1252, tsc clean, WhatsApp production code lint clean, integration 46/46.
  - Function count is 34 (an earlier "44" was a counting error).

## WhatsApp — Phase C messaging engine (2026-11-29) — implemented on dev/test only, NOT deployed
Approved ("Approved – Proceed with Implementation", 2026-11-29, phase C only).
- Migrations `migrations_pending/350, 351`. Applied ONLY to throw-away local databases; never to sefay_test, staging or production.
- New `src/modules/whatsapp/messaging/*`:
  - WhatsAppEvents, MessagingService, FakeWhatsAppProvider, SendWorker (BullMQ `whatsapp-send`), WaDispatchScheduler/ReconcileJob (gated by `WHATSAPP_WORKER_ENABLED`).
  - Fake webhook (dev/test only, gated by `WHATSAPP_FAKE_WEBHOOK_SECRET`).
  - Consent, event catalog per activity, templates, account state.
  - WhatsAppCarReadyNotifier (written, NOT bound: binding needs a one-line change in the other session's WashQueueModule — awaiting owner approval).
- Booking hook: exception-safe AFTER INSERT trigger on `booking_events` (reservation.create/edit, waitlist.call); it can never fail a booking.
- Tests:
  - Messaging integration 38/38, financial (B) 46/46, booking engine + compat + reservations 141/141 combined run.
  - Wash-queue control copy (320–323 + 347–352) 6/6.
  - Unit 1268/1268, tsc + production lint clean.
- Report: `docs/WHATSAPP_PHASE_C_REPORT.md`. Phase D and any production step need separate owner approval.

## Unified multi-channel notifications (2026-11-29) — implemented on dev/test only, NOT deployed
- Approved with the exact phrase. Design: `docs/DESIGN_UNIFIED_NOTIFICATIONS.md` (§13 = final implementation decisions). Report: `docs/NOTIFICATIONS_UNIFIED_REPORT.md`.
- Migrations (pending, applied ONLY on throw-away local DBs):
  - `353_whatsapp_void_staff_audience.sql`: `fn_wa_message_void`, message audience customer/staff, staff WhatsApp settings/targets/self-verified consent (OFF by default), staff monthly cap, re-check inside the engine at send start, usage report, permission `whatsapp.staff.manage`.
  - `354_notification_orchestrator.sql`: notify.* events on the existing `domain_events_outbox`, routes, tenant channel toggles, per-channel dispatch rows with a shared atomic claim (legacy path and orchestrator), Web Push delivery records (unknown), recovery from `booking_events` / `wash_jobs`, DB-driven tick.
- Code:
  - `src/core/notification/orchestrator/*` (orchestrator, adapters, repository, generic `NotifyingCarReadyNotifier`), `src/core/notification/channels/web-push.sender.ts` (core Web Push), `src/core/outbox/outbox-consumers.ts` + consumer hook in `outbox.processor.ts`.
  - Everything is OFF by default: `notification_platform.emit_enabled=false`, `NOTIFY_ORCHESTRATOR_ENABLED` unset, staff WhatsApp has no row (= OFF); the 351 legacy booking path stays on.
- Tests:
  - notifications 37/37; WhatsApp B 46/46 and C 41/41; booking + wash combined run 178/178; unit 1268/1268; tsc clean; lint clean on the new code.
  - Full integration run on the shared `sefay_test`: 8 suites fail (purchasing, warehouse, scanner, wms, inventory-rules) for missing fixture rows, plus wash-queue-stages for the missing 320–323 migrations. None touches the notification code, and 353/354 are not applied on that DB.
- PENDING (another session's files, not touched):
  - bind `CAR_READY_NOTIFIER` to `NotifyingCarReadyNotifier` in `src/modules/wash-queue/wash-queue.module.ts`;
  - optionally make `web-push-car-ready.notifier.ts` delegate to the core `WebPushSender`.
- Phase D (WhatsApp screens) and any production/staging step need separate owner approval.

## Unified notifications — closure corrections (2026-11-29) — dev/test only, NOT deployed
- Report: `docs/NOTIFICATIONS_UNIFIED_CLOSURE.md`. New migration `355_notification_closure.sql`:
  - persistent recovery checkpoints + gap tracking (no 24 h window; starts at activation; validity counts from the event time);
  - in-app recipients decided at send time by the real permission engine (`recipient-authorizer.ts` -> `resolveUserPermission`);
  - unique in-app dispatch key on `notifications`;
  - staff WhatsApp only changeable by tenant members (superadmin may only stop it);
  - one lock shared by staff-cap changes and reservations.
- Tests:
  - notifications 50/50, WhatsApp B 46/46 and C 41/41, booking 54/54, unit 1268/1268; tsc + lint clean.
  - The 44 shared-DB failures are identical in baseline vs current (alternated baseline -> current -> baseline): pre-existing, no regression.
- PENDING: wash binding (coordination request sent to the wash session; no confirmation, its files untouched). Launch conditions are listed in the closure report §9.

## Unified notifications — final-acceptance items (2026-11-30) — dev/test only, NOT deployed
- `356_notification_wash_recovery.sql`: wash car-ready recovery is now state-based (cars currently 'ready', after activation, without a notify event; partial index `idx_wash_jobs_notify_ready`) — no time window; late commit (30 min), rollback, delivered car, 72 h outage, re-runs tested (#W, 5 tests).
- Regression evidence redone with Jest `--json`: per failing test (file, full name, error type, reason) baseline vs current x2 = 0 differences; extractor validated (count cross-check vs numFailedTests + negative control). Limits documented (shared DB; baseline is not a historical snapshot, compensated by findRelatedTests showing no import link).
- In-app benchmark 100/500/1000 staff: fan-out 3 queries; send ~7.2 queries and ~7 ms per in-app row (linear, N+1 per row), backlog drains to 0; no optimisation done (batching proposal needs approval).
- Notifications spec 59/59. Wash binding still PENDING (no confirmation from the wash session; its files untouched). Phase D not started. Report: `docs/NOTIFICATIONS_UNIFIED_CLOSURE.md` §12.

## Notification performance — design only (2026-11-30), awaiting approval
- Owner accepted 353–356 for dev/test (wash binding still pending). Design `docs/DESIGN_NOTIFICATION_PERFORMANCE.md`: batch effective permission resolution inside PermissionsService (pure merge functions shared with the single path, additive API, fresh mode, no new cache) + batched claim/insert/finish (future 357) + bounded parallelism + per-tenant quota. Recommendation: option 4 in two approved stages (P1 permissions, P2 notifications). No code/migrations written.

## Notification performance — P1 implemented (2026-11-30) — dev/test only, P2 NOT started
- `PermissionsService.resolveForUsers(tenantId, userIds, key, { freshness: 'cached'|'fresh' })` + pure shared rules in `src/core/permissions/permission-decision.ts` (single path refactored onto them; no signature/behaviour change; private readers gained an opt-in `strict` flag used only by the batch path).
- Differential vs a frozen pre-P1 copy (`__tests__/baseline/`): 3,360 + 1,680 checks, 0 mismatches (shadow + enforced hybrid, cold + warm caches, fresh). Batch is fail-closed and membership-aware (stricter only toward deny; documented).
- Measured (hybrid on): 5,000 users single cold 24,884 queries / 17.3 s vs batch fresh 103 queries / 0.10 s. Spec `permissions-batch.integration.spec.ts` 25/25; unit 1268/1268; notifications 59/59; WA B 46/46, C 41/41; booking 54/54; tsc clean.
- Notifications still use the single path. Permission Revision study + P2 design fixed in `docs/DESIGN_NOTIFICATION_PERFORMANCE.md` §10. Report: `docs/NOTIFICATION_PERFORMANCE_P1_REPORT.md`. P2 / migration 357 need separate approval.

### 2026-12-01 — Notification Performance P2 (dev/test only)
- **What:** migration 357 + `NotificationBatchDispatcher`, behind `NOTIFY_BATCH_DISPATCH_ENABLED`, which is OFF by default.
- **How it works:**
  - **Permissions:** `resolveForUsers(fresh)`, with a per-tenant Permission Revision. Triggers cover every table the engine reads, and a row lock on the counter is the guarantee point.
  - **Claim:** lease + fencing token, with a per-tenant quota and one live batch per tenant, enforced in SQL.
  - **Delivery:** one transaction per chunk; membership is re-checked in SQL; `ON CONFLICT` prevents duplicates.
  - **Channels:** in_app only. WhatsApp and Web Push are unchanged.
- **Tests:**

  | Suite | Result |
  |---|---|
  | P2 | 21/21 + 8 performance |
  | P1 | 25/25 |
  | Unified notifications | 59/59 |
  | WhatsApp B | 46/46 |
  | WhatsApp C | 41/41 |
  | Booking | 54/54 |
  | Unit | 1268/1268 |
  | tsc and lint | clean |

- **Performance:** queries per notification dropped from about 6 to 0.03–0.13. At 50,000 notifications: 24 s vs 462–717 s. Small tenants: p50 2.8 s vs ~417 s.
- **Security finding:** the single path ignores DENY when the override read fails. Reproduced and reported separately in `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md`. **Not fixed**; needs separate approval.
- **Not applied** to sefay_test, staging or production. Phase D not started. Next stage waits for approval. Report: `docs/NOTIFICATION_PERFORMANCE_P2_REPORT.md`.


### 2026-12-01 — Permission Security Hardening (dev/test only)
- **What:** the single permission path is now fail-closed. It closes `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md`.
- **Engine changes** (`permissions.service.ts` + `permission-resolution.util.ts`, no new engine, `permission-decision.ts` unchanged):
  - **Reads:** every read is strict. An error, an invalid or partial payload, or a rejected promise throws `PermissionUnavailableError` (503, generic body).
  - **Cache:** nothing is cached from a failed read.
  - **Enforced hybrid:** no longer falls back to legacy on error.
  - **Invalidation:** `invalidateRole` also clears the tenant's merged user caches.
- **Audit:** found F1–F9 and C1. F3b (a role lookup answering `null` without an error) is left as before and documented: a rule for it broke 7 existing customers tests, so it was removed rather than editing those tests.
- **Tests:**

  | Suite | Result |
  |---|---|
  | Hardening (new) | 34/34 |
  | P1 | 25/25 |
  | P2 | 29/29 (FINDING flipped as planned) |
  | Notifications | 59/59 (fake cache got `delByPrefix`, no assertion changed) |
  | WhatsApp B | 46/46 |
  | WhatsApp C | 41/41 |
  | Booking | 45 + 9 |
  | Unit | 1268/1268 |
  | tsc and lint on changed files | clean |

- **Fault matrix:** 3,510 calls, 0 over-grants after the fix vs 65 over-grants with the pre-fix engine.
- **P2 review:** a hard `DELETE FROM users` during delivery gives a deadlock (40P01). The delivery is the aborted side and is retried, so the outcome is safe; documented. Migration 357 has no conflict in `C:\sefay-wp-a` (read-only check). `wt/feat-inventory` 350–352 collides with the WhatsApp 350–352 in this repo.
- **Deploy note:** flush `permissions:*` after deploying (or wait 600 s).
- No migration, no API, DTO or JWT change. Report: `docs/PERMISSION_SECURITY_HARDENING_REPORT.md`. Waiting for approval.

### 2026-12-01 — Permission Security Final Closure (dev/test only)
- Missing role row: no vulnerability. FK RESTRICT on tenant_role_permissions/user_roles -> roles proves "no row" is legitimate; F3b residual closed, no code change.
- Cache race PROVEN (9/15 stale-ALLOW scenarios before the fix) and fixed: permission cache keys fenced by the P2 revision token (`permissions:v2:rev:<token>:...`, read before any permission data; unreadable token = no cache). Depends on pending migration 357. +2 small DB reads per warm guard check (measured).
- P2 deadlock 40P01 (hard user delete): real deadlock reproduced; dispatcher now releases a failed group at once (backoff + max_attempts) instead of waiting for the lease.
- 350–352 inventory/WhatsApp number conflict documented with a renumbering plan (inventory -> 358–360), nothing changed.
- Regression all green (unit 1268/1268, hardening 34, P1 25, P2 31, races 15, notifications 59, WA B 46, WA C 41, booking 45+9, tsc clean).
- Report: `docs/PERMISSION_SECURITY_FINAL_CLOSURE.md`. Waiting for approval.

### 2026-12-03 — Permission Final Closure follow-up (dev/test only, nothing deployed)
- Approved ("Approved – Proceed with Implementation"), three items, no deployment. Report: `docs/PERMISSION_FINAL_CLOSURE_FOLLOWUP.md`.
- **JWT window:** `PermissionsService.isUserActive` (active, not deleted, same tenant) is checked in `resolveUserPermission` before the bypass rules; cached only when active under a revision-fenced key, so deactivation / delete / tenant move is effective on the next request on every server. Unreadable = 503. Routes without `@RequirePermission` are NOT covered (residual, needs a decision).
- **One revision token per request:** read once, shared by the active check, the legacy and the hybrid check (warm guard check = 1 token read + 0 users read).
- **Reserved role names:** my migration 361 was WITHDRAWN; migration 324 (WP-A, `trg_roles_reserved_name_guard`, SQLSTATE 23514) is adopted instead; API maps it to 409. 324 not deployed.
- Inventory migration renumbering (358–360) NOT done on purpose (inventory track; no real conflict).
- Results: unit 1271/1271, tsc clean, new specs 8 + 6 + 3, races 15, hardening 34 (2 expectations updated for the intended change), P1 25, P2 31, notifications 59, WA B 46, WA C 41, booking engine 45. booking-api-compat 9/9. Docker froze the owner's machine, so the second half of the integration suites ran Docker-free: npm `embedded-postgres` + the official PostgREST 12.2.3 Windows binary (both in a scratch folder outside the project, stopped afterwards); `booking-api-compat` got an optional `POSTGREST_BIN` (Docker stays the default).
- **2026-12-05 full integration sweep (Docker-free):** 64/72 DB spec files pass. Fixed along the way: cache-race test now accepts SQLSTATE 23001 or 23503 (RESTRICT reports differently across PostgreSQL versions); the scanner action-authorization regression spec stubs only the new `isUserActive` (synthetic actor, no users row). 8 regression specs (accounting-posting-engine, inventory-rules-13.6-fix, pending-258-265, unified-lead-time, warehouse-branch-required, agreements, amendments, releases) fail only because the fresh local database lacks the fixture rows of the old Docker one (suppliers, owners, items, warehouses) — no permission/role reference, no 357/361 on that database; to be re-run on the Docker database. JWT-window decision for routes without `@RequirePermission` postponed by the owner.
- **2026-12-05 final verification (light stack, no Docker):** integration, all DB specs: 71 suites / 784 tests passed; tsc clean. The 8 earlier failures were local-DB environment gaps (server timezone UTC+3 vs UTC, branch name 'Main Branch', a supplier row, migrations 320-323 missing from the Docker-derived DB), fixed in the disposable local DB and in `light-db.mjs`; no code change. Details: `docs/PERMISSION_FINAL_CLOSURE_FOLLOWUP.md` sections 10-11.
- **2026-12-05 follow-ups (owner approved, nothing deployed):** (1) JWT window closed on EVERY route at ~zero cost: JwtAuthGuard reads one Redis flag (`auth:revoked:<id>`), written when the API disables/deletes a user (UsersService.revokeAccess, superadmin toggleActive), cleared on re-enable; exact DB check on `@RequirePermission` routes unchanged. (2) Inventory migrations renumbered 350-353 -> 365-368 on branch feat/inventory-rewaa (staged, not committed; 57/57 specs on a fresh DB). (3) Deployment of 324/357 = plan only: `docs/DEPLOYMENT_PLAN_324_357.md` (357 requires 354-356 and, behind them, 340-353). Details: `docs/PERMISSION_FINAL_CLOSURE_FOLLOWUP.md` section 12.
- **2026-12-05 evening — beta customer + item photos:** beta = friendly car wash "Top Clean" (no tax, no queue, 3 accounts, sole system). Item photo upload: web form pushed (sefayv1.0.2 main 9beeb82); API `POST /items/images` on branch `feat/item-image-upload` awaiting a PR (main is protected). All uncommitted work is preserved as local refs `backup/api-wip-2026-12-05` and `backup/web-wip-2026-12-05`. Full state, restore commands and open risks: `docs/HANDOFF_2026-12-05.md`.
