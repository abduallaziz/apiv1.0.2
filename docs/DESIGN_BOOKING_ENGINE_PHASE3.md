# تصميم المرحلة الثالثة — محرّك الحجوزات والانتظار والموارد على السيرفر

**الإصدار 3 — معتمد للتنفيذ في بيئة التطوير والاختبار فقط (2026-11-28).** يتضمن: الملاحظات الـ12، فصل الدفع عن التحرير، النشر التدريجي، عزل الفروع بالرفض الافتراضي، وحماية منطق الطاولات أثناء التراجع (§9.1). النشر للإنتاج يحتاج موافقة مستقلة.
المرجع: `C:\Fp\sefay-android\SEFAY_BOOKING_SPEC.md` + محرّك أندرويد `com.sefay.pos.booking`.
التاريخ: 2026-11-28

### جدول تتبّع الملاحظات
| # | الملاحظة | القسم |
|---|---|---|
| 1 | النشاط ← أنواع الموارد المسموحة (قاعدة صارمة، ليس `kind`) | 2.1، 3.1 |
| 2 | مهلة عدم الحضور 10 دقائق، قابلة للتعديل بصلاحية | 2.1 (`booking_settings`)، 6 |
| 3 | منع الحجز المزدوج في المواعيد المستقبلية المتداخلة | 3.3 |
| 4 | كل الكتابات القديمة والجديدة عبر قواعد موحدة | 5 |
| 5 | ترحيل صلاحيات بدون منح الحساس تلقائياً | 6 |
| 6 | إعدادات على مستوى المنشأة + تخصيص للفرع | 2.1 (`booking_settings`) |
| 7 | جداول التخصيص والموارد المتعددة الذرّية | 2.1 (`booking_assignments`)، 3.4 |
| 8 | ربط الإشغال بجلسة خدمة، والفاتورة منفصلة | 2.1 (`booking_sessions`)، 3.5 |
| 9 | ترحيل الحجوزات والإشغالات الحالية بلا فقدان | 7 |
| 10 | عزل المنشآت والفروع في Realtime وAPI والمهام المجدولة | 8 |
| 11 | الاعتماد على 320–323 غير المرفوعة | 9 |
| 12 | اختبارات لكل ما سبق | 10 |

---

## 1. المراجعة المعمارية (الموجود اليوم)

| الموجود | ملاحظة |
|---|---|
| `tables` (045) | حالة `available/occupied/reserved/cleaning`؛ الكود يستخدم `available↔occupied` فقط |
| `fn_open_dine_in_table` (072 ← 235) | يقفل `tables` بـ `FOR UPDATE` ويفتح طلباً `pending` (طلب مفتوح واحد لكل طاولة: `uq_orders_open_per_table`) |
| `fn_checkout_dine_in_table` (072) | يعيد الطاولة `available` ويكمل الطلب |
| `dine-in.repository.releaseEmptyTable` | SQL مباشر: `UPDATE tables SET status='available'` |
| `table_reservations` (045) | `confirmed/seated/cancelled/no_show`؛ بدون `branch_id/deleted_at/version`؛ **فحص التعارض ثم الإدخال بدون قفل** (`reservations.repository.ts:86`)؛ الحذف نهائي (`:98`) |
| `waitlist_entries` (045) | `waiting/seated/cancelled`؛ الإجلاس غير ذرّي (`openTable` ثم كتابة منفصلة) |
| `PATCH /tables/:id` | **يقبل `status` مباشرة** (`update-table.dto.ts:25`) — يتجاوز أي قاعدة |
| `PATCH /reservations/:id` | **يقبل `status` مباشرة** (`update-reservation.dto.ts:35`) |
| الصلاحيات | كل شيء `tables.manage`؛ ممنوحة في البذرة لـ superadmin/owner/manager/cashier |
| Realtime (073/074) | RLS على `tables/orders/order_items` حسب **المنشأة فقط** (`app_metadata.tenant_id`)، بدون فرع |
| أداة الترحيل (`migrate.ts:77-82`) | تطبّق **كل ملف غير مطبّق** مرتباً بالاسم — لا تشترط التسلسل |

**القرار المعماري:** جدول واحد لكل مفهوم، ومحرّك واحد في قاعدة البيانات (دوال plpgsql) هو **الطريق الوحيد للكتابة**. نوسّع `table_reservations` و`waitlist_entries` (لا جداول موازية)، ونضيف ما لا يوجد: الموارد، أنواعها المسموحة، الجلسات، التخصيصات، الإعدادات، التدقيق، ومنع التكرار.

---

## 2. تصميم قاعدة البيانات

### 2.1 جداول جديدة

**`booking_resource_types`** — كتالوج الأنواع على مستوى المنصة (ليس لكل منشأة؛ لا يعدّله إلا ترحيل):
`code PK (table/seating/lane/bay/technician), uses_capacity bool, is_person bool`.

**`booking_activity_resource_types`** — **القاعدة الصارمة للملاحظة 1** (منصّة، يعدّلها ترحيل فقط):
`activity_code text, resource_type text FK → booking_resource_types, PRIMARY KEY(activity_code, resource_type)`.
بذرة: `restaurant→table`، `cafe→table,seating`، `carWash→lane`، `carWorkshop→bay,technician`.

**`booking_resources`**
| عمود | ملاحظة |
|---|---|
| id uuid PK, tenant_id, branch_id NOT NULL | |
| activity_code text NOT NULL | |
| type text NOT NULL | |
| | **`FOREIGN KEY (activity_code, type) REFERENCES booking_activity_resource_types`** ← يستحيل إنشاء نوع غير مسموح للنشاط على مستوى قاعدة البيانات |
| name, capacity (>0), zone | |
| kind text NULL | **تسمية عرض فقط** (طاولة/أرضية/كنب) للتفضيل في الانتظار — لا تمنح أي صلاحية ولا تتجاوز `type` |
| table_id uuid NULL FK → tables | ربط 1:1 مع طاولة المطعم/الكافيه |
| user_id uuid NULL FK → users | للفنّي (`type=technician` فقط، CHECK) |
| enabled, version, deleted_at, created_at, updated_at | |
فهارس: `UNIQUE(tenant_id, branch_id, activity_code, name) WHERE deleted_at IS NULL`؛ `UNIQUE(table_id) WHERE table_id IS NOT NULL AND deleted_at IS NULL`؛ `CHECK (table_id IS NULL OR type IN ('table','seating'))`.
بالإضافة: الدالة `fn_booking_resource_upsert` ترفض النشاط إن لم يكن **مفعّلاً للمنشأة/الفرع** (`activity-profiles`: `branch_activities` ← `tenant_activities` ← `tenants.activity`) — فلا يُنشأ مورد لنشاط غير مفعّل حتى لو كان النوع مسموحاً للنشاط.

**`booking_services`** — `id, tenant_id, activity_code, name, estimated_minutes, enabled, version, deleted_at`.
**`booking_service_resource_types`** — `service_id, resource_type, qty (افتراضي 1), PRIMARY KEY(service_id, resource_type)`، مع `FOREIGN KEY (activity_code, resource_type) → booking_activity_resource_types` (عبر عمود activity_code منسوخ) ← لا تطلب خدمة نوعاً غير مسموح لنشاطها.

**`booking_settings`** — **الملاحظة 2 و6**:
| عمود | ملاحظة |
|---|---|
| id, tenant_id NOT NULL | |
| branch_id NULL | `NULL` = إعداد المنشأة؛ قيمة = تخصيص للفرع |
| reservations_enabled, waitlist_enabled bool NULL | |
| no_show_minutes int NULL | **افتراضي المنشأة = 10** |
| call_window_minutes int NULL | افتراضي 10 |
| hold_lead_minutes, max_empty_seats int NULL | |
| cleaning_minutes jsonb NULL | `{"table":2,"seating":2}` |
| default_duration_minutes jsonb NULL | مدة الحجز الافتراضية لكل نشاط (لحساب التداخل) |
| version, updated_at, updated_by | |
`UNIQUE(tenant_id) WHERE branch_id IS NULL`؛ `UNIQUE(tenant_id, branch_id) WHERE branch_id IS NOT NULL`.
**الحلّ الفعّال** (`fn_booking_effective_settings(tenant, branch)`): لكل حقل: قيمة الفرع إن لم تكن NULL، وإلا قيمة المنشأة، وإلا الثابت الافتراضي. كل دوال المحرّك تقرأ من هذه الدالة فقط.

**`booking_sessions`** — **الملاحظة 8**: جلسة خدمة فعلية (عميل جالس / سيارة في الغسيل).
| عمود | ملاحظة |
|---|---|
| id, tenant_id, branch_id, activity_code | |
| source_kind `reservation/waitlist/walk_in`, source_id NULL | |
| party_size, customer_name | |
| status `active/finished` | |
| started_at, work_done_at, ended_at | |
| order_id NULL FK → orders | **رابط فقط**؛ المحرّك لا يقرأ/يعدّل الفواتير. «مدفوعة وما زال جالساً» = جلسة `active` + فاتورة مدفوعة |
| version, created_at, updated_at | |

**`booking_assignments`** — **الملاحظة 7**: التخصيص (الحالي والمستقبلي) لكل مورد.
| عمود | ملاحظة |
|---|---|
| id, tenant_id, branch_id | |
| resource_id FK, resource_type | |
| owner_kind `reservation/waitlist/session`, owner_id | |
| kind `hold/booked/occupied` | `hold` = محجوز مؤقتاً لعميل مُستدعى؛ `booked` = حجز مستقبلي على مورد محدد؛ `occupied` = جلسة فعلية |
| period tstzrange NOT NULL | للحالي: `[started, )` مفتوح؛ للمستقبلي: `[start_at, end_at)` |
| released_at NULL | |
| قيود | انظر 3.3 |

**`booking_resource_state`** — حالة المورد المحسوبة (للعرض والـ Realtime): `resource_id PK, occupancy (available/held/occupied/cleaning/disabled), cleaning_until, active_session_id, version, updated_at`. **تكتبها دوال المحرّك فقط**، وهي انعكاس لـ `booking_assignments` (مصدر الحقيقة للتداخل هو `booking_assignments`).

**`booking_events`** — تدقيق إلحاقي فقط (`REVOKE UPDATE, DELETE`): `id, tenant_id, branch_id, entity_kind, entity_id, action, actor_id, from_status, to_status, payload jsonb, created_at`.

**`booking_requests`** — منع التكرار: `PRIMARY KEY(tenant_id, request_key), entity_kind, entity_id, created_at` (تُنظَّف بعد 7 أيام).

كل جدول جديد: `tenant_id`، `deleted_at` (حيث ينطبق)، RLS، `GRANT ALL … TO service_role` في نفس الملف، وتسجيل في `branch_isolation_tables` للجداول المملوكة للفرع.

### 2.2 توسيع الجداول الموجودة (إضافات فقط)

**`table_reservations`** + `branch_id, activity_code, service_id, number, vehicle, start_at, end_at, preferred_zone, preferred_kind, arrived_at, session_id, version, updated_by, deleted_at, legacy bool`.
- الحالات تُضاف للـ CHECK: `arrived_waiting, assigned, in_service, completed`. `seated` تبقى صالحة للصفوف القديمة.
- `table_id` يبقى؛ للحجوزات الجديدة التخصيص في `booking_assignments`.

**`waitlist_entries`** + `activity_code, service_id, number, vehicle, preferred_zone, preferred_kind, queue_key, call_attempt, called_at, call_deadline, arrived_at, session_id, version, updated_at, updated_by, deleted_at`.
- الحالات تُضاف: `call_pending, called, arrived, assigned, in_service, completed, no_show`. `seated` تبقى صالحة.

**`tables`**: بدون أعمدة جديدة. `status` تصبح **مشتقة** يكتبها المحرّك فقط (انظر 5).

### 2.3 أثر التعديلات على الموجود
| الكائن | الأثر |
|---|---|
| `tables` | لا تغيير هيكلي؛ trigger حارس يمنع تغيير `status` من خارج المحرّك (5) |
| `table_reservations` / `waitlist_entries` | أعمدة جديدة NULL-able + توسيع CHECK؛ الصفوف القديمة لا تُمس إلا بالترحيل الموصوف في 7 |
| `orders` | لا تغيير؛ يُقرأ `table_id`/`status` للترحيل فقط |
| `fn_open/checkout_dine_in_table` | تُعاد كتابتها لتستدعي المحرّك (نفس التوقيع والمخرجات) |
| واجهات `/tables`, `/reservations`, `/waitlist`, `/tables/:id/open…` | تبقى بنفس العقد، لكن داخلياً تمر عبر المحرّك (5) |
| الويب الحالي | يعرض الحالات الجديدة كنص حتى المرحلة الرابعة |

---

## 3. قواعد العمل

### 3.1 الأنواع المسموحة (ملاحظة 1)
ثلاث طبقات، كلها في قاعدة البيانات لا في الكود فقط:
1. **FK** `(activity_code, type)` ← لا يوجد مورد بنوع غير مسموح.
2. **FK** في `booking_service_resource_types` ← لا توجد خدمة تطلب نوعاً غير مسموح.
3. **دالة التخصيص** ترفض: مورد من نشاط غير نشاط الخدمة (`RESOURCE_WRONG_ACTIVITY`)، نوع غير مطلوب في الخدمة (`RESOURCE_TYPE_NOT_NEEDED`)، نشاط غير مفعّل للفرع (`ACTIVITY_NOT_ENABLED`).
`kind` لا يدخل في أي من هذه الفحوص؛ هو فقط فلتر اختياري للانتظار.

### 3.2 المهلة والاستدعاء
- عدم الحضور للحجز = `start_at + no_show_minutes` (افتراضي **10**).
- الاستدعاء: `call_deadline = now + call_window_minutes`؛ الاستدعاء برسالة يبقى `call_pending` بلا مهلة حتى يتأكد التسليم.
- المهمة المجدولة (انظر 8) تحوّل المتأخر إلى `no_show` وتفك `hold`.
- تأكيد الحضور ومهمة المهلة يقفلان نفس الصف ← من يأخذ القفل أولاً يفوز، والثاني يرى الحالة الجديدة (لا حالة نصفية).

### 3.3 منع الحجز المزدوج — الحالي والمستقبلي (ملاحظة 3)
**قيد قاعدة بيانات (لا يعتمد على الكود):**
```
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE booking_assignments ADD CONSTRAINT ex_booking_no_overlap
  EXCLUDE USING gist (resource_id WITH =, period WITH &&)
  WHERE (released_at IS NULL);
```
- أي تخصيصين **غير محررين** لنفس المورد بفترتين متداخلتين **مستحيلان** — سواء حجز مستقبلي مع حجز مستقبلي، أو حجز مستقبلي مع جلسة جارية (الجلسة الجارية فترتها `[started, infinity)` حتى تُغلق).
- تحرير الجلسة يغلق الفترة `[started, ended)`، ويضيف تخصيص `cleaning` بفترة `[ended, ended+cleaning)` (نوع `occupied` بمالك `session`) حتى لا يُحجز المورد أثناء التنظيف.
- الحجز **بدون مورد محدد** (الأكثر شيوعاً) لا يحجز مورداً؛ يُفحص التوفر فقط بعدد الموارد المناسبة غير المتداخلة. عند تحديد مورد (أو اقتراب الموعد بـ `hold_lead_minutes`) يُنشأ تخصيص `booked` ويحميه القيد.
**المعاملة:** كل دالة: `SET LOCAL lock_timeout`، قفل صف الكيان `FOR UPDATE`، قفل صفوف الموارد المطلوبة `FOR UPDATE` **بترتيب id تصاعدي** (يمنع الجمود)، فحص `version`، الإدراج — وأي انتهاك للقيد (`23P01`) يُترجم إلى `RESOURCE_CONFLICT`.

### 3.4 الموارد المتعددة (ملاحظة 7)
- الخدمة تعرّف أنواعها وكمياتها (`booking_service_resource_types`)، مثل الورشة: `bay×1 + technician×1`.
- `fn_booking_assign(owner, [resource_ids], version)` تخصص **كل الموارد في معاملة واحدة**: إن فشل أي مورد (مشغول، نوع خطأ، تداخل) تُلغى المعاملة كلها ولا يبقى تخصيص جزئي.
- التخصيص الجزئي المقصود (وصل الفني ولم يفضَ الموقع) مدعوم: الحالة تبقى `arrived_waiting` حتى تكتمل كل الأنواع، وكل خطوة ذرّية بذاتها.

### 3.5 الجلسة والفاتورة (ملاحظة 8)
- الإجلاس / إدخال السيارة ينشئ `booking_session` + تخصيصات `occupied` في معاملة واحدة.
- فتح الطاولة للبيع (`fn_open_dine_in_table`) يربط `orders.id` بالجلسة (`order_id`) — **ولا يحدد الإشغال**؛ الإشغال يحدده المحرّك.
- الدفع يغيّر `orders` فقط. إنهاء الجلسة (مغادرة/تسليم) يغيّر الإشغال فقط. لا يغلق أحدهما الآخر تلقائياً، باستثناء: لا يمكن إنهاء جلسة لها طلب مفتوح غير مدفوع إلا بصلاحية (يطابق سلوك أندرويد الحالي).

### 3.6 بقية القواعد (كما في أندرويد)
تفضيل النوع (`preferred_kind`)، الأولوية (`queue_key` لا يتغيّر إلا بصلاحية)، التنظيف التلقائي، منع التكرار بـ `request_key`، وكل دالة تكتب في `booking_events`.

---

## 4. مخطط الحالات
**الحجز:** `confirmed → arrived_waiting → assigned → in_service → completed`؛ `confirmed → cancelled | no_show`؛ `arrived_waiting → cancelled`؛ `no_show → arrived_waiting` (بصلاحية `booking.override_no_show`)؛ `seated` (قديم) ≡ `assigned`.
**الانتظار:** `waiting → call_pending → called → arrived → assigned → in_service → completed`؛ `waiting/call_pending/called/arrived → cancelled`؛ `called → no_show` (المهمة)؛ `no_show → arrived` (بصلاحية)؛ `seated` (قديم) ≡ `assigned`.
**المورد:** `available ↔ held → occupied → cleaning → available`؛ `disabled` من الإعدادات.
الانتقالات تُفرض في الدوال **وفي trigger** على الجدولين (يرفض أي انتقال غير موجود في الجدول، ويرفض تغيير الحالة إن لم تكن الجلسة معلّمة `app.booking_engine = on`).

---

## 5. طريق كتابة واحد (ملاحظة 4)

**آلية الحماية في قاعدة البيانات:** دوال المحرّك تضبط `SET LOCAL app.booking_engine = 'on'`. triggers `BEFORE INSERT/UPDATE/DELETE` على `table_reservations`, `waitlist_entries`, `booking_assignments`, `booking_sessions`, `booking_resource_state`, وعلى عمود `tables.status`، ترفض الكتابة إن لم يكن المتغير مضبوطاً. النتيجة: **حتى لو بقي كود قديم يكتب مباشرة، قاعدة البيانات ترفضه**.

**تحويل كل مسار كتابة قائم:**
| المسار القائم | المكان | بعد التحويل |
|---|---|---|
| `POST /reservations` | `reservations.repository.ts:122` | ← `fn_booking_reservation_create` (فحص تداخل + قفل) |
| `PATCH /reservations/:id` (حقول) | `:132` | ← `fn_booking_reservation_edit` |
| `PATCH /reservations/:id` بـ `status` | dto:35 | يُترجم: `seated`←check-in+assign، `cancelled`←cancel، `no_show`←mark (بصلاحية)، `confirmed`←accept-late؛ أي انتقال غير مسموح ← 409 |
| `DELETE /reservations/:id` | `:98` (حذف نهائي) | ← إلغاء + `deleted_at` (لا حذف نهائي) |
| `POST /waitlist` | `waitlist.repository.ts:56` | ← `fn_booking_waitlist_add` |
| `PATCH /waitlist/:id/seat` | `:66` + `openTable` | ← `fn_booking_waitlist_assign` (ذرّي) |
| `PATCH /waitlist/:id/cancel` | `:82` | ← `fn_booking_waitlist_cancel` |
| `POST /tables/:id/open` | `fn_open_dine_in_table` | الدالة تُعاد كتابتها: إن لم توجد جلسة ← `fn_booking_walk_in` ثم فتح الطلب |
| `POST /tables/:id/release` | `releaseEmptyTable` SQL مباشر | ← `fn_booking_release` |
| `POST /tables/:id/checkout` | `fn_checkout_dine_in_table` | يكمل الطلب فقط. **الدفع منفصل عن تحرير الطاولة**: الطاولة لا تصبح متاحة إلا بعد مغادرة العميل (`end session`) ثم انتهاء مدة التنظيف المعتمدة. **وضع توافق مؤقت** (`legacy_release_on_checkout`) للمنشآت الحالية فقط، داخلي وغير معروض كإعداد، ويُطفأ نهائياً للمنشأة لحظة تفعيل النظام الجديد لها (`booking_engine_enabled=true`) ولا يمكن إعادة تشغيله؛ المنشآت الجديدة تبدأ بدونه |
| `PATCH /tables/:id` بـ `status` | dto:25 | `status` يُرفض (400) إلا `disabled/enabled` ← `fn_booking_resource_set_enabled` |
| `POST/PATCH/DELETE /tables` | `tables.repository.ts` | يبقى + trigger ينشئ/يحدث/يعطّل `booking_resources` المقابل في نفس المعاملة |
| الويب/أندرويد | — | لا يملكان أي كتابة مباشرة على الجداول (service_role في السيرفر فقط) |

---

## 6. الصلاحيات وترحيلها (ملاحظة 5)

| الصلاحية | الغرض | من يأخذها في الترحيل |
|---|---|---|
| `booking.view` | رؤية اللوحة | كل دور عنده `tables.manage` |
| `booking.operate` | إضافة انتظار/حجز، استدعاء، تأكيد حضور، تخصيص، إجلاس، تحرير، نقل | كل دور عنده `tables.manage` (يحافظ على التشغيل الحالي) |
| `booking.cancel` | إلغاء حجز/انتظار | owner, manager, superadmin + **cashier** (لأنه يستطيع اليوم عبر `tables.manage`) |
| `booking.override_no_show` | قبول حضور بعد «لم يحضر» | owner, manager, superadmin **فقط** |
| `booking.reorder` | تغيير ترتيب الانتظار | owner, manager, superadmin **فقط** |
| `booking.resources.manage` | إنشاء/تعديل/تعطيل الموارد والخدمات | owner, manager, superadmin (cashier لا، رغم `tables.manage`) |
| `booking.settings` | تعديل المهلة والإعدادات (منشأة/فرع) | owner, superadmin؛ manager للفرع فقط |

**قاعدة الترحيل:** يُقرأ من `tenant_role_permissions` و`user_permissions_override` الحالية: كل (دور/مستخدم) عنده `tables.manage` يأخذ `view + operate` (+`cancel` كما في الجدول). **الصلاحيات الحساسة لا تُمنح عبر `tables.manage` أبداً**، بل حسب اسم الدور فقط، والأدوار المخصصة لا تأخذها إلا بمنح يدوي. `tables.manage` تبقى كما هي لواجهات البيع والطاولات.

---

## 7. ترحيل البيانات القائمة (ملاحظة 9)

ترحيل واحد ذرّي (`BEGIN … COMMIT`) + تقرير أعداد قبل/بعد، **بدون حذف أو تعديل حقول قائمة** (فقط ملء أعمدة جديدة وإنشاء صفوف جديدة):

1. **الطاولات:** لكل `tables` غير محذوفة ← `booking_resources(type='table', activity_code` من نشاط الفرع (restaurant/cafe)، `table_id`, نفس الاسم والسعة`)`. الطاولة المحذوفة لا تُنشأ.
2. **الإشغال الحالي:** لكل طاولة لها `orders.status='pending'` (أو `tables.status='occupied'`) ← `booking_session(active, source=walk_in, order_id, started_at=orders.created_at)` + تخصيص `occupied` بفترة `[started_at, )`. الطاولة `occupied` بلا طلب ← جلسة بلا `order_id` (تُذكر في التقرير).
3. **`tables.status='cleaning'`** ← تخصيص تنظيف ينتهي بعد الإعداد. `reserved` ← يُترك (يُحسب من الحجوزات).
4. **الحجوزات:** `branch_id` ← من فرع الطاولة؛ `start_at = reservation_time`؛ `end_at = start_at + المدة الافتراضية`؛ `activity_code` ← نشاط الطاولة؛ `legacy=true`.
   - `confirmed` مستقبلية لها `table_id` ← تخصيص `booked`. **إن تعارضت مع حجز آخر** (ممكن اليوم لغياب القفل): لا تُحذف؛ يُنشأ التخصيص للأقدم، والأحدث يبقى `confirmed` بدون تخصيص ويُسجَّل في `booking_events (action='migration.conflict')` وفي تقرير الترحيل لمراجعة المدير.
   - `seated/cancelled/no_show` تبقى كما هي (تاريخية)، بدون تخصيصات.
5. **الانتظار:** `waiting` ← `queue_key=created_at`، `number` حسب ترتيب اليوم؛ `seated` تبقى تاريخية؛ `table_id` يبقى.
6. **الإعدادات:** صف منشأة لكل منشأة بالقيم الافتراضية (`no_show_minutes=10`). وعلم داخلي في `booking_tenant_flags`: `legacy_release_on_checkout=true`, `booking_engine_enabled=false` للمنشآت الحالية (يحافظ على سلوك اليوم أثناء الانتقال فقط). ليس جزءاً من `booking_settings` ولا يظهر في واجهة الإعدادات.
7. **التحقق داخل الترحيل:** أعداد قبل = بعد لكل جدول؛ كل طاولة لها مورد واحد؛ كل طلب مفتوح له جلسة؛ وإلا `RAISE EXCEPTION` ← تُلغى المعاملة كاملة.
**التراجع:** ملف تراجع يحذف الصفوف الجديدة فقط (المعرّفة بـ `legacy`/مصدرها) والأعمدة الجديدة؛ البيانات الأصلية لم تُلمس.

---

## 8. العزل (ملاحظة 10)

- **API:** كل نقطة `@BranchScoped` + `tenant` من التوكن؛ الدوال تستقبل `tenant_id` و`branch_id` وتتحقق أن كل مورد/كيان يخصهما (`WRONG_BRANCH`). المستخدم المعزول بفرع لا يرى/يكتب إلا فرعه.
- **RLS:** على كل جدول جديد ومُوسَّع: `tenant_id = app_metadata.tenant_id` **و** (`branch_id = ANY(app_metadata.branch_ids)` **أو** `app_metadata.all_branches = true`). **القائمة الفارغة أو الغائبة = لا وصول لأي فرع** (deny by default). `all_branches` يُضبط في التوكن فقط لمن يملك الصلاحية الصريحة `branches.access_all` (تُمنح في الترحيل لـ owner وsuperadmin، وmanager فقط إن كان اليوم غير معزول بفرع). نفس المعيار في `app.tenant_id` لجلسات `runInTenantContext`.
- **Realtime:** يُنشر فقط `booking_resource_state`, `table_reservations`, `waitlist_entries` (+ `tables` الموجود). الحماية بـ RLS أعلاه (ليس فلتر العميل)؛ فلتر `branch_id=eq.X` عند الاشتراك لتقليل الحِمل فقط. **يتطلب** إضافة `branch_ids` إلى `app_metadata` في توكن Realtime (`auth.service.ts:449,704,838`) — **معتمد** بشرط التوافق: الحقول تُضاف فقط ولا يتغيّر أي حقل قائم؛ التوكنات القديمة بلا الحقلين ← لا وصول للبيانات الجديدة فقط (الجداول القائمة تبقى بسياساتها الحالية) حتى أول تجديد للتوكن؛ يُختبر مع مجموعة اختبارات المصادقة الحالية (دخول، تجديد، تبديل فرع، مستخدم معزول، مالك).
- **المهمة المجدولة:** `fn_booking_tick()` عبر BullMQ (نفس آلية outbox) كل 30 ثانية: تعمل بـ service_role لكنها **تعالج كل منشأة في معاملة منفصلة**، وتقرأ إعدادات كل (منشأة/فرع) بنفسها، ولا تجمع أي بيانات بين المنشآت؛ كل حدث تكتبه يحمل `tenant_id/branch_id` الخاص به. فشل منشأة لا يوقف البقية.
- **المزامنة بالسحب:** `GET /booking/board?updated_since` بنفس الحراسة.

---

## 9. الترحيلات والاعتماد على 320–323 (ملاحظة 11)

**الفحص:** 320–323 (غير مرفوعة، جلسة أخرى) لا تذكر `tables`, `table_reservations`, `waitlist_entries`, الصلاحيات، ولا `branch_isolation_tables` (فحص نصي للملفات الأربعة). أسماء كائناتنا كلها `booking_*` / `fn_booking_*` ولا تتقاطع معها.
**أداة الترحيل** تطبّق أي ملف غير مطبّق بأي ترتيب (`migrate.ts:82`)، فلو نُشرت 340+ قبل 320–323 أو بعدها، تنجح الحالتان ما دام لا اعتماد متبادل.
**قواعد لضمان ذلك:**
- لا يُشير أي ملف من 340+ إلى كائن من 320–323.
- كل ملف idempotent (`IF NOT EXISTS`، `CREATE OR REPLACE`، `DROP … IF EXISTS` قبل إعادة تعريف دالة لتفادي التحميل المزدوج).
- اختبار CI: تطبيق 340–346 على قاعدة **بدون** 320–323، ثم تطبيق 320–323 بعدها، والعكس — كلاهما ينجح.
- **عند التنفيذ (2026-11-28):** وُجد أن 324–326 مستخدمة في قاعدة الاختبار المحلية لعمل آخر (fiscal/roles، 2026-11-23)، فرُقّمت ترحيلاتنا **340–346** ووُضعت في `migrations_pending/` (لا تُطبَّق تلقائياً على أي قاعدة).

| رقم | الملف | المحتوى | يمس الموجود؟ |
|---|---|---|---|
| 340 | `booking_catalog_and_core` | `btree_gist`، الأنواع، النشاط←الأنواع، الموارد، الخدمات، الإعدادات، الجلسات، التخصيصات (+قيد EXCLUDE)، الحالة، التدقيق، الطلبات + RLS + GRANT + عزل الفروع | لا |
| 341 | `booking_extend_reservations_waitlist` | أعمدة + توسيع CHECK + فهارس | إضافة فقط |
| 342 | `booking_engine_functions` | دوال الكتابة + `fn_booking_tick` + `fn_booking_effective_settings` | لا |
| 343 | `booking_guard_triggers_and_legacy_bridge` | triggers الحراسة + جسر triggers على `orders`/`tables` (الدفع لا يحرر، التحرير = مغادرة) **بدون استبدال** `fn_open/checkout_dine_in_table` + مزامنة `tables`→`booking_resources` | **نعم**: سلوك الكتابة على الجداول القائمة |
| 344 | `booking_permissions` | الصلاحيات + ترحيلها (6) | إضافة فقط |
| 345 | `booking_backfill` | ترحيل البيانات (7) + التحقق | إضافة صفوف/ملء أعمدة |
| 346 | `booking_realtime_rls` | نشر Realtime + RLS بالفرع | سياسات RLS جديدة |
بالإضافة (كود TypeScript، ليس ترحيلاً): وحدة `src/modules/booking` جديدة، وتحويل `reservations/waitlist/dine-in` repositories للدوال، و`branch_ids` في توكن Realtime.
**خطة النشر التدريجي (لا اعتماد على تزامن الترحيل والكود):**
| مرحلة | ما يُنشر | السلوك | شرط المرور | التراجع |
|---|---|---|---|---|
| A | 340، 341، 342، 344 | إضافات فقط، لا شيء يستخدمها | الترحيلات تنجح على نسخة من الإنتاج المعزولة | حذف الكائنات الجديدة (ملفات down) |
| B | كود السيرفر الجديد (يكتب عبر دوال المحرّك **فقط إن** `booking_engine_enabled` للمنشأة، وإلا المسار القديم حرفياً) | لا تغيير لأي منشأة | اختبارات التوافق تمر على المسارين | إرجاع الإصدار السابق — لا حالة جديدة كُتبت |
| C | 345 (ملء البيانات) + 343 **في وضع `warn`**: triggers الحراسة تسجّل الكتابة الخارجية في `booking_events` بدل الرفض | لا رفض لأي كتابة | صفر تسجيلات `guard.bypass` لمدة متفق عليها | إطفاء trigger بعلم إعداد، بلا نشر |
| D | تفعيل المنشآت تدريجياً (`booking_engine_enabled=true`): منشأة اختبار ← منشآت قليلة ← الكل | المنشأة المفعّلة تمر بالمحرّك، والبقية بالقديم | لا أخطاء بيع/طاولات، ومطابقة الحالة | إعادة العلم `false` لمنشأة ← ترجع للمسار القديم فوراً (البيانات المكتوبة متوافقة لأن الأعمدة القديمة تُحدَّث أيضاً) |
| E | 343 وضع `enforce` + 346 (RLS/Realtime) | الحراسة ترفض الكتابة الخارجية | كل المنشآت مفعّلة | الرجوع لـ `warn` بعلم، بلا نشر |
### 9.1 حماية منطق الطاولات أثناء التراجع
- منشأة لم تُفعَّل بعد ← سلوكها القديم (تحرير عند الدفع) مؤقتاً.
- عند أول تفعيل يُكتب `engine_activated_at` (لا يُمسح أبداً) و`legacy_release_on_checkout=false` نهائياً؛ trigger يرفض إعادته `true` متى وُجد `engine_activated_at`.
- **التراجع لا يعني المسار القديم بالكامل:** العلم `booking_engine_enabled=false` بعد تفعيل سابق ← وضع `fallback`: الكتابة عبر الدوال القديمة لكن الدفع **لا** يحرر الطاولة، والجلسات/الحجوزات/التخصيصات تبقى كما هي ويستمر تحديثها (الدوال القديمة تمر بنفس جداول المحرّك).
- التراجع يتم عبر `fn_booking_engine_rollback(tenant)` فقط: يفحص أولاً سلامة الحالة (لا تخصيص يتيم، لا جلسة بلا مورد، تطابق حالة الطاولات)؛ إن فشل الفحص **لا يُنفَّذ** ويُرجع قائمة المشاكل، ويُستخدم إجراء الاستعادة الآمن `fn_booking_engine_reconcile(tenant)` (يعيد بناء `tables.status` من الجلسات والتخصيصات دون حذف) ثم يُعاد المحاولة.
- اختبارات آلية: تفعيل ← تراجع ← الدفع لا يحرر؛ الجلسات والحجوزات محفوظة؛ محاولة إعادة `legacy_release_on_checkout=true` ← رفض؛ حالة غير سليمة ← التراجع مرفوض.

- **مسارات البيع لا تتوقف في أي مرحلة:** `fn_open/checkout_dine_in_table` تُعاد كتابتها بفرع داخلي حسب العلم، لا باستبدال.
- **اختبار التوافق:** نفس مجموعة اختبارات API تعمل مرتين (علم مطفأ/مفعّل) + اختبار «كود قديم + قاعدة جديدة» و«كود جديد + قاعدة قبل 343».

---

## 10. الاختبارات (ملاحظة 12)

**تكامل حقيقي** على قاعدة Docker المحلية (حارس `db-safety`)، تشغيل متسلسل:
| المجال | الاختبارات |
|---|---|
| الأنواع المسموحة | إنشاء `lane` لمطعم ← رفض من FK؛ خدمة مغسلة تطلب `table` ← رفض؛ تخصيص مورد نشاط آخر ← `RESOURCE_WRONG_ACTIVITY`؛ نشاط غير مفعّل للفرع ← رفض؛ `kind` مزيف لا يتجاوز شيئاً |
| التداخل المستقبلي | حجزان لنفس الطاولة 8:00–9:00 و8:30–9:30 ← الثاني يُرفض؛ 8:00–9:00 و9:00–10:00 ← ينجحان (حدود نصف مفتوحة)؛ حجز مستقبلي فوق جلسة جارية ← رفض؛ أثناء التنظيف ← رفض؛ بعد تحرير ← ينجح؛ **20 طلب متوازٍ** على نفس الفترة ← واحد ينجح فقط |
| التزامن | جهازان يخصصان نفس المورد؛ إلغاء متزامن مع تخصيص؛ تأكيد حضور متزامن مع مهمة المهلة؛ نفس `request_key` مرتين ← كيان واحد؛ `version` قديم ← `STALE_VERSION` |
| الموارد المتعددة | ورشة: موقع حر + فني مشغول ← لا يُخصص أي منهما (ذرّية)؛ تخصيص جزئي متعمّد ثم إكمال؛ ترتيب الأقفال لا يسبب جموداً (اختبار متوازٍ عكسي) |
| الجلسة والفاتورة | دفع قبل الأكل يبقي الجلسة؛ إنهاء جلسة بطلب مفتوح ← رفض بدون صلاحية؛ الدفع لا يحرر الطاولة في النظام الجديد؛ التحرير بعد المغادرة + التنظيف فقط؛ وضع التوافق يعمل فقط بعلم مطفأ ويستحيل تفعيله بعد التفعيل |
| توافق API القديم | كل نقاط `/reservations`, `/waitlist`, `/tables/:id/*` بنفس المدخلات والمخرجات (اختبارات snapshot للاستجابة)؛ `PATCH status` بانتقال ممنوع ← 409؛ كتابة SQL مباشرة على `table_reservations` ← رفض من trigger |
| الصلاحيات | cashier: operate/cancel نعم، override/reorder/settings/resources لا؛ manager: إعدادات الفرع فقط؛ دور مخصص عنده `tables.manage` ← view+operate فقط؛ مستخدم معزول بفرع لا يرى فرعاً آخر |
| الإعدادات | قيمة الفرع تغلب المنشأة؛ NULL في الفرع ← قيمة المنشأة؛ الافتراضي 10 دقائق |
| ترحيل البيانات | قاعدة مزروعة ببيانات قديمة (طاولات مشغولة بطلبات، حجوزات متعارضة، انتظار، محذوفات) ← بعد الترحيل: الأعداد متطابقة، كل طلب مفتوح له جلسة، التعارض مسجّل لا محذوف، الحالات التاريخية كما هي؛ ثم التراجع يعيد القاعدة كما كانت |
| العزل | `branch_ids` فارغة ← لا وصول (ليس وصولاً شاملاً)؛ `all_branches` بدون الصلاحية الصريحة ← يُتجاهل؛ توكن قديم ← يدخل طبيعياً للنظام القائم؛ Realtime: مستخدم منشأة A لا يستقبل أحداث منشأة B ولا فرع آخر معزول؛ المهمة المجدولة تعالج منشأتين بإعدادات مختلفة بشكل مستقل؛ فشل منشأة لا يوقف الأخرى |
| ترتيب الترحيل | 340–346 بدون 320–323 ثم معها، والعكس |
**أندرويد:** بقاء اختبارات المحرّك المحلي الـ 60+ كما هي، وإضافة اختبارات عقد للعميل الجديد.

---

## 11. المخاطر المتبقية
1. **ترحيل 343 يغيّر سلوك الكتابة على جداول قائمة** — مُعالج بالنشر التدريجي (§9): وضع `warn` أولاً، وعلم لكل منشأة، وتراجع بلا نشر. يبقى خطر صيانة مسارين مؤقتاً حتى المرحلة E.
2. **تعارضات الحجوزات القديمة** (ممكنة اليوم) — لن تُحذف، لكن تحتاج مراجعة يدوية من المدير بعد الترحيل.
3. **`branch_ids` + `all_branches` في التوكن** — رفض افتراضي للقائمة الفارغة قد يحجب مستخدمين لم يُعيَّن لهم فرع اليوم عن البيانات الجديدة؛ الترحيل يُخرج قائمة بهم للمراجعة قبل المرحلة E.
4. **`btree_gist`** يجب أن يكون متاحاً في Supabase (متاح عادة) — يُتحقق منه أول خطوة في التنفيذ.
5. **أداء قيد EXCLUDE ومهمة الـ tick** على المنشآت الكبيرة — فهارس GiST + معالجة على دفعات؛ يُقاس في الاختبار.
6. **الويب الحالي** سيعرض الحالات الجديدة كنص خام حتى المرحلة الرابعة.
7. **مسارات المغسلة** كموارد (`lane`) لن تُربط بـ `wash_jobs` الحالي في هذه المرحلة — مصدران لحالة المغسلة حتى نوحّدها بعد استقرار عمل الجلسة الأخرى.
8. **ترقيم الترحيلات** قد يتعارض إن رفعت الجلسة الأخرى ملفات جديدة قبلنا — يُفحص المجلد لحظة التنفيذ.
