# إغلاق نظام الإشعارات الموحد: التصحيحات النهائية (2026-11-29)

**البيئة:** dev/test فقط. الترحيلات 353 و354 و355 مطبّقة على قواعد Docker محلية مؤقتة فقط. لا إنتاج ولا staging، ولا Meta حقيقي، ولا دفع، ولا تكاليف خارجية. المرحلة D لم تبدأ.

## 1. التصحيحات المنفذة

| # | الطلب | ما نُفّذ |
|---|---|---|
| 1 | استعادة دائمة للأحداث | Checkpoint دائم لكل مصدر + تتبع الفجوات + نافذة تداخل للمغسلة، معالجة على دفعات، بداية عند التفعيل، وفصل الاستعادة عن صلاحية الإرسال |
| 2 | الصلاحيات الفعلية | المستلمون المرشحون حسب العضوية والفرع فقط. القرار النهائي **وقت الإرسال** عبر محرك سيفاي نفسه (`resolveUserPermission` ← `PermissionsService`)، لا محرك موازٍ |
| 3 | In-App ذري | قيد فريد `uq_notifications_dispatch_key (tenant_id, data->>'dispatch_key')`، والمحوّل يعامل 23505 كإرسال سابق |
| 4 | صلاحيات واتساب الموظفين | التفعيل والاستهداف والحد لعضو نشط في المنشأة فقط. سُحب المفتاح من superadmin، وأُضيف `fn_wa_staff_platform_stop` (إيقاف فقط، مُدقّق) |
| 5 | حالات الحد الشهري | قفل واحد مشترك بين تعديل الحد والحجز، و7 حالات حدّية مختبرة، والسياسة موثّقة (§5) |
| 6 | تحقق رقم الموظف | يبقى تجريبيًا. الرمز لا يُعاد لأي حساب غير test. قناة حقيقية + اعتماد Meta = شرط إطلاق (§9) |
| 7 | الانحدار الكامل | مقارنة Baseline/Current: لا تراجع جديد (§3) |
| 8 | المغسلة | أُرسل طلب تنسيق لجلسة المغسلة، ولا رد. **الربط معلّق** (§8) |

## 2. نتائج الاختبارات (تشغيل فعلي)

| المجموعة | النتيجة |
|---|---|
| الإشعارات الموحدة | **50/50** (+13 جديدة لهذا الإغلاق) |
| واتساب B | 46/46 |
| واتساب C | 41/41 |
| الحجوزات (engine + compat + reservations) | 54/54 |
| المغسلة: اختبارات الوحدة (ضمن اختبارات الوحدة) | ناجحة |
| المغسلة: انحدار قاعدة البيانات (`wash-queue-stages`) | يفشل كما في الـ Baseline (ترحيلات 320–323 غير مطبقة على `sefay_test`) |
| كامل اختبارات الوحدة | 1268/1268 |
| tsc | نظيف |
| lint للكود الجديد والمعدّل | نظيف |

**الاختبارات الجديدة:**
- **الاستعادة:** توقف 48 ساعة وتوقف 72 ساعة، عدم الاستعادة التاريخية + الدفعات، الفجوات (معاملة متأخرة + id متراجع).
- **الصلاحيات:**
  - سحب صلاحية دور المنشأة بعد الحدث وقبل الإرسال؛
  - دور مخصص عبر `user_roles` + `tenant_role_permissions`؛
  - DENY على مستوى المستخدم (hybrid)؛
  - تعطيل العضو بعد الحدث.
- **In-App:** 10 عمال متزامنون + تعطل بعد الإدراج = صف واحد.
- **الإدارة:** superadmin لا يفعّل ولا يستهدف، ويوقف فقط.
- **الحد الشهري:** 4 اختبارات.
- **رمز التحقق:** لا يُعاد لحساب غير test.

## 3. مقارنة Baseline مقابل Current (الاختبارات الـ44)

**الطريقة:**
- **النسختان:**
  - Baseline = نسخة مطابقة من المشروع **بدون** تغييرات هذه المرحلة: حُذف orchestrator وweb-push.sender وoutbox-consumers وترحيلات 353–355، وأُعيد `outbox.processor.ts` و`notification.module.ts` لأصلهما (tsc نظيف).
  - Current = المشروع الحالي.
- **نفس القاعدة ونفس البيانات (`sefay_test`):** تشغيل متتابع Baseline ← Current ← Baseline، لإثبات ثبات النتيجة على نفس الحالة.
- **قيد:** هذه المواصفات تعمل عبر PostgREST المحلي المربوط بـ `sefay_test`. عزلها في قاعدة مستقلة يتطلب تعديل البنية المشتركة (ممنوع)، لذلك استُعمل التشغيل المتناوب. تغييرات هذه المرحلة ليست على تلك القاعدة أصلًا (353–355 غير مطبقة عليها).

| الملف | Baseline 1 | Current | Baseline 2 |
|---|---|---|---|
| inventory-rules-13.6-fix | 8 فشل / 8 | 8 / 8 | 8 / 8 |
| scanner-action-authorization-13.21 | 1 فشل / 4 | 1 / 4 | 1 / 4 |
| warehouse-branch-required | 5 / 5 | 5 / 5 | 5 / 5 |
| wash-queue-stages | 6 / 6 | 6 / 6 | 6 / 6 |
| wms-13.20 | 1 / 14 | 1 / 14 | 1 / 14 |
| purchasing agreements | 7 / 7 | 7 / 7 | 7 / 7 |
| purchasing amendments | 7 / 7 | 7 / 7 | 7 / 7 |
| purchasing releases | 9 / 9 | 9 / 9 | 9 / 9 |
| **المجموع** | **44** | **44** | **44** |

**الخلاصة:**
- الـ44 فشلًا موجودة قبل التعديلات بنفس العدد في كل ملف، ولا يوجد تراجع جديد.
- **الأسباب:**
  - بيانات مرجعية ناقصة في القاعدة المشتركة (supplier = null، «no rows»)؛
  - ترحيلات المغسلة 320–323 غير مطبقة.
- لم تُصلَح هذه الوحدات، ولم تُعدَّل القاعدة المشتركة.

## 4. سلامة الصلاحيات المخصصة
- **مصدر القرار:** لا يوجد في SQL أي قرار صلاحية للمستلم. القرار في TS عبر `PermissionEngineAuthorizer`، وهو المسار نفسه الذي يطبّقه `PermissionGuard`:
  - قاعدة المالك؛
  - الأدوار النظامية والمخصصة؛
  - `tenant_role_permissions` منحًا وسحبًا؛
  - `user_permissions_override` (عند تفعيل المسار الهجين)؛
  - مجموعة الأدوار من `user_roles` كما في الـ JWT.
- **وقت الإرسال:** تُعاد قراءة العضوية والحالة والفرع، ثم الصلاحية. أي سحب بعد إنشاء الإشعار يمنعه (`skipped: no_permission` / `not_an_active_member` / `outside_branch_scope`).
- **الكاش:** `PermissionsService` يخزّن الصلاحيات 10 دقائق، ومسار الكتابة القائم في سيفاي يُبطل الكاش. سلوك الإشعارات مطابق لسلوك الـ API.

## 5. الحد الشهري لرسائل الموظفين: السياسة المحاسبية

- **المنطقة الزمنية:** `Asia/Riyadh`.
- **الشهر:** الشهر الميلادي لـ `reserved_at` بتوقيت الرياض.
- **ما يُحتسب:** الحجوزات `reserved` و`settled` لرسائل الجمهور `staff` المحجوزة في الشهر الحالي. المحرَّر لا يُحتسب.
- **حالات حدّية:**
  - حجز الشهر السابق يبقى في شهره حتى لو حُرر أو سُوّي متأخرًا بعد بداية الشهر الجديد.
  - تخفيض الحد لا يمس الحجوزات القائمة، ويمنع الجديد فقط.
  - إلغاء الحد = غير مفروض، وإعادة تفعيله تعمل فورًا.
- **التزامن:** تعديل الحد والحجز يشتركان في قفل واحد لكل منشأة، فلا يتجاوز أي حجز الحد النافذ وقت حجزه.

لا تغيير على معادلة المحفظة أو مصفوفة القيود أو قواعد التسوية، ولا رصيد سالب.

## 6. ضمانات استعادة الأحداث
- **Checkpoint دائم** في `notification_recovery_state`:
  - `booking_events.id` للحجوزات؛
  - المغسلة: استُبدلت نافذة الـ10 دقائق في 356 بمسح قائم على الحالة (انظر §12.1).
  - لا يعتمد على نافذة زمنية، فتوقف 48 أو 72 ساعة يُستعاد بالكامل (مختبر).
- **الفجوات** (`notification_recovery_gaps`):
  - id تجاوزه المسح ولم يكن ظاهرًا يُعاد فحصه في كل دورة: إن ظهر يُعالج (`filled`)، وإن لم يظهر خلال مهلة السماح يُغلق `abandoned`. لا شيء يُحذف.
  - حدث فشل بناؤه يبقى فجوة مفتوحة تُعاد محاولتها، ولا يتخطاه المسح بصمت.
- **التفعيل:** يضبط الـ checkpoint على اللحظة الحالية، فالأحداث السابقة للتفعيل أو أثناء الإيقاف لا تُرسل أبدًا.
- **الفصل عن الصلاحية:** الصلاحية تُحسب من **وقت وقوع الحدث** (`occurred_at`) لا من وقت استعادته. الحدث المستعاد وقد انتهت صلاحيته يُسجَّل `expired` ولا يُرسل. نداء الانتظار بعد 72 ساعة سُجّل expired، وتأكيد الحجز القادم أُرسل مرة واحدة.
- **عدم إعادة المعالج:** يُفحص `source_event` قبل البناء، والمفاتيح الفريدة في الـ outbox وصفوف الإرسال.
- **الدفعات:** حد لكل دورة (`p_batch`)، وبحد أقصى 1000 فجوة لكل قفزة.

## 7. ضمانات منع التكرار
- **الحدث:** فريد على الـ outbox.
- **القناة/الجمهور/المستلم:** فريد على `notification_dispatches`، وهو الـ claim المشترك بين المسارين.
- **المحرك:** `occurrence_key`.
- **المالية:** حجز واحد لكل رسالة، وقيد idempotent.
- **In-App:** قيد فريد على `notifications` (ذري).
- **Web Push:** صف لكل (إرسال × اشتراك)، والمجهول لا يُعاد.
- لا ادعاء exactly-once لدى المزوّدين الخارجيين.

## 8. حالة ربط المغسلة: معلّق
- أُرسل طلب تنسيق صريح لجلسة «برنامج المغسله» (جلسة سحابية)، ولم يصل تأكيد. بحسب تعليماتك لم يُعدَّل أي ملف من ملفاتها.
- **الملفات المتعارضة:**
  - `src/modules/wash-queue/wash-queue.module.ts`: سطر ربط `CAR_READY_NOTIFIER`.
  - `src/modules/wash-queue/web-push-car-ready.notifier.ts`: توحيد الإرسال على `WebPushSender` وإزالة النسخة المكررة.
- **الجاهز:** `NotifyingCarReadyNotifier` مختبر بمعزل:
  - مطابقة حرفية للسلوك الحالي عند إطفاء المنسّق؛
  - عدم تكرار Web Push؛
  - استقلال واتساب عن Web Push.
- **بعد التأكيد:** الربط ثم اختبار المغسلة الفعلية (الخدمة الحقيقية) والرجوع للمسار السابق.

## 9. شروط الإطلاق التجاري (إلزامية قبل أي تشغيل حي)
1. قناة حقيقية لإرسال رمز تحقق الموظف، باعتماد مستقل. الرمز لا يُعاد أبدًا في البيئة الحية.
2. اعتماد Meta الفعلي لكل القوالب، بما فيها `sefay_staff_new_booking`.
3. اعتماد الفوترة المركزية وتفعيل `live_sending_enabled` (المرحلة B).
4. إكمال ربط المغسلة واختبارها الفعلي.
5. تطبيق 347–355 على staging ثم الإنتاج بموافقة مستقلة.
6. تشغيل العامل وRedis في البيئة الحية مع المراقبة.

## 10. المخاطر المتبقية
- **المغسلة:** أُغلق خطر نافذة الـ10 دقائق في 356 (§12.1).
- **الأدوار المخصصة:** تُحتسب عبر `user_roles`، وتجاوزات المستخدم تُطبّق فقط عند تفعيل المسار الهجين (`ENFORCE_HYBRID_PERMISSIONS`). هذا مطابق تمامًا لما يطبّقه الـ API اليوم.
- **مرشحو In-App** هم كل أعضاء الفرع. صفوف الإرسال أكثر، والكثير منها يُغلق `skipped`. هذا ثمن عدم تكرار محرك الصلاحيات في SQL.

## 11. الملفات والترحيلات

**جديد:**
- `src/database/migrations_pending/355_notification_closure.sql`
- `src/core/notification/orchestrator/recipient-authorizer.ts`
- `docs/NOTIFICATIONS_UNIFIED_CLOSURE.md`

**معدّل:**
- `src/core/notification/orchestrator/{channel-adapters,notify.types,notify.repository,notification-orchestrator.service}.ts`
- `src/core/notification/notification.module.ts`
- `src/core/notification/__tests__/notification-orchestrator.integration.spec.ts`
- `docs/DESIGN_UNIFIED_NOTIFICATIONS.md` (§14)
- `STATUS.md`
- `src/database/migrations_pending/README.md`

الترحيلات 350–354 لم تُعدَّل في هذه المرحلة.


## 12. ملحق القبول النهائي (2026-11-30)

### 12.1 استعادة أحداث المغسلة بدون نافذة زمنية (ترحيل 356)
- **الترحيل:** `356_notification_wash_recovery.sql`.
  - يعيد تعريف `fn_notify_recover` **بنفس التوقيع**، فلا ينشأ overload.
  - يضيف فهرسًا جزئيًا واحدًا: `idx_wash_jobs_notify_ready ON wash_jobs(ready_at) WHERE status='ready' AND deleted_at IS NULL`.
  - فهرس فقط، لا يغيّر سلوك المغسلة، ولم يُعدَّل أي ملف من ملفات جلستها.
- **المبدأ:** الاستعادة تعتمد على **الحالة** لا على الزمن. كل دورة تمسح السيارات التي تنطبق عليها ثلاثة شروط: حالتها الآن `ready`، وجاهزيتها بعد التفعيل، وليس لها حدث notify بعد.
  - **التزام متأخر بأي مقدار:** المعاملة تظهر عند التزامها، فتُلتقط في الدورة التالية.
  - **تراجع:** المعاملة المتراجعة لا وجود لها، فلا حدث.
  - **سيارة سُلّمت قبل الاستعادة:** لم تعد `ready`، فلا إشعار قديم.
  - **منع التكرار:** القيد الفريد على الـ outbox `(tenant, event_type, occurrence_key)`، مع `NOT EXISTS`.
  - **الفصل عن الصلاحية:** الصلاحية تُحسب من `occurred_at = ready_at`.
  - **الأداء:** الفهرس الجزئي يحصر المسح في السيارات المنتظرة فقط، والمعالجة على دفعات `p_batch`.
- **لماذا لم تُستعمل آلية فجوات الحجوزات:** `wash_jobs` ليس سجل أحداث بتسلسل أرقام، ومفاتيحه UUID، فلا توجد فجوات يمكن اكتشافها. المسح بالحالة أبسط وأقوى هنا.
- **الاختبارات (#W): 5 اختبارات، كلها ناجحة.**
  1. **التزام متأخر:** معاملة التزمت بعد 30 دقيقة (أكثر من النافذة القديمة) بينما تقدّمت الدورات. استُعيدت مرة واحدة، وإعادة التشغيل لم تضف شيئًا.
  2. **تراجع:** لا حدث.
  3. **سيارة سُلّمت:** لا حدث.
  4. **توقف 72 ساعة:** سيارة ما زالت منتظرة استُعيدت مرة واحدة، ووقت الحدث هو `ready_at`. تكرار الدورات لم يضف أي صف إرسال.
  5. **قبل التفعيل:** السيارات الجاهزة قبل التفعيل لا تُعاد، والفهرس موجود.
- **حد التحقق:** لم أشغّل الاختبار الجديد على نسخة 355 لإثبات أنه كان سيفشل بالنافذة القديمة. الاستنتاج منطقي فقط: `ready_at` قبل 30 دقيقة أقدم من النافذة.

### 12.2 دليل عدم التراجع (Jest JSON reporter)
- **الإصلاح:**
  - **الخلل السابق:** الاستخراج كان معطلًا. كل الملفات أعطت البصمة نفسها `e2c942ab`، وهي بصمة النص «?».
  - **الآن:** يُستعمل `--json --outputFile`. يُستخرج لكل اختبار فاشل: المسار، والاسم الكامل، ونوع الخطأ، والسطر الأول من السبب.
- **التحقق من المستخرِج نفسه:**
  1. يتوقف بخطأ إذا اختلف عدد ما استخرجه عن `numFailedTests` الذي يحسبه Jest.
  2. **ضبط سلبي:** نسخة معدّلة عمدًا (اختبار حُوّل لناجح، وسبب آخر غُيّر) أظهرت الفرقين بالضبط: `ONLY` و`CHANGED`.
- **Baseline:** نسخة من المشروع حُذفت منها ملفات هذه المرحلة: orchestrator/، وoutbox-consumers.ts، والترحيلات 353–356، ومواصفة الإشعارات.
  - **تحفظ:** بقيت الملفات المعدّلة (مثل `outbox.processor.ts` و`notification.module.ts`) بنسختها الحالية. السبب أن المشروع فيه تعديلات غير مُلتزمة من جلسات أخرى، فلا يمكن استرجاع أصلها بدقة.
  - **التعويض:** شغّلت `jest --findRelatedTests` على كل ملفات المرحلة، ولم يُرجع أيًّا من الـ8 ملفات. أي لا يستورد أيٌّ منها كود هذه المرحلة.
- **التشغيل:** على نفس `sefay_test`، Baseline مرة واحدة وCurrent مرتين.

| المقارنة | النتيجة |
|---|---|
| Baseline | 60 اختبار، 16 ناجح، 44 فاشل (8 ملفات) |
| Current 1 / Current 2 | 60 / 16 / 44 |
| Baseline مقابل Current 1 | **0 فروق** (نفس الأسماء، والنوع، والسبب) |
| Baseline مقابل Current 2 | **0 فروق** |
| اختبارات تغيّرت نتيجتها | لا يوجد |

**توزيع الأسباب (Baseline = Current):**

| السبب | العدد |
|---|---|
| `TypeError: Cannot read properties of null (reading 'id')`: بيانات مرجعية ناقصة | 23 |
| `JSON object requested, multiple (or no) rows returned` | 13 |
| `thrown: Object {}`: فشل في beforeAll (wash-queue-stages، ترحيلات 320–323 غير مطبقة) | 6 |
| `expect(received).toBe(expected)` | 1 |
| `ForbiddenException: picking action requires permission "inventory.fulfill"` | 1 |

**القائمة الكاملة (Baseline، مطابقة حرفيًا لـ Current):**

| الملف | الاختبار | النوع | السبب |
|---|---|---|---|
| wms-13.20.regression.spec.ts | Advanced Warehouse Management (migration 13.20) 14. permission checks: warehouse.manage and warehouse.approve exist and are seeded | Error | Error: expect(received).toBe(expected) // Object.is equality |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 1: reservation availability excludes damaged/expired stock Test 1: normal available stock can still be reserved | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 1: reservation availability excludes damaged/expired stock Test 2: reserved quantity reduces availability for subsequent reservations | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 1: reservation availability excludes damaged/expired stock Test 3: damaged quantity cannot be reserved | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 1: reservation availability excludes damaged/expired stock Test 4: expired quantity cannot be reserved | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 1: reservation availability excludes damaged/expired stock Test 5: partially damaged stock only allows reserving the sellable remainder | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 2: transfer location <-> warehouse consistency validation (existing behavior, locked in) Test 1: valid warehouse/location transfer succeeds | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 2: transfer location <-> warehouse consistency validation (existing behavior, locked in) Test 2: invalid source location (belongs to a different warehouse) is rejected | AssertionError | JSON object requested, multiple (or no) rows returned |
| inventory-rules-13.6-fix.regression.spec.ts | inventory rules regression (Migration 13.6-fix) Fix 2: transfer location <-> warehouse consistency validation (existing behavior, locked in) Test 3: invalid destination location (belongs to a different warehouse) is rejected | AssertionError | JSON object requested, multiple (or no) rows returned |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) creates a release successfully within the committed limit, with a server-computed snapshot | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) rejects a release that exceeds the remaining committed quantity (overage_policy=block) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) allows an open-ended (Open Blanket) agreement_item to release any quantity, skipping the overage check | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) keeps the snapshot isolated from later agreement_pricing changes | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) rolls back the entire release atomically if one item is invalid -- no orphan header left behind | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) drives the lifecycle submit -> approve, recording approval_history from the Service (no RPC in approve) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) a subsequent release against the same item respects quantity already consumed by an approved release | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) enforces tenant isolation: a release from another tenant is not visible | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| releases.regression.spec.ts | Releases module (migrations 128-133, 138) fn_create_agreement_release rejects a cross-agreement item at the DB level, with zero orphan rows, even when called directly (bypassing Service validation) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) rejects a commercial amendment_type when the agreement is not approved | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) allows administrative_correction regardless of agreement status | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) drives the full lifecycle: draft -> submitted -> approved, with modify/add/discontinue all applied atomically, and approval_history recorded exactly once | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) rejects approving a draft amendment | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) rejects a modify delta against an item with no existing committed_quantity (open-ended) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) cannot cancel an approved amendment (terminal state) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| amendments.regression.spec.ts | Amendments module (migrations 131, 136-137) enforces tenant isolation: an amendment from another tenant is not visible | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| wash-queue-stages.regression.spec.ts | wash queue v2 auto-assigns free workers, one order each, and leaves the extra order waiting unassigned | Error | Error: thrown: Object {} |
| wash-queue-stages.regression.spec.ts | wash queue v2 runs an order through two stages and then ready, clearing the owner between stages | Error | Error: thrown: Object {} |
| wash-queue-stages.regression.spec.ts | wash queue v2 refuses a claim on an order owned by someone else and a finish by a non-owner | Error | Error: thrown: Object {} |
| wash-queue-stages.regression.spec.ts | wash queue v2 requires a worker before start when the tenant says so and none is free or auto-assign is off | Error | Error: thrown: Object {} |
| wash-queue-stages.regression.spec.ts | wash queue v2 lets only the allowed roles assign by hand | Error | Error: thrown: Object {} |
| wash-queue-stages.regression.spec.ts | wash queue v2 gives a freed worker the oldest waiting order | Error | Error: thrown: Object {} |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) creates a draft agreement with items | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) rejects approve on a draft agreement (not yet submitted) | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) drives the full lifecycle: draft -> submitted -> approved -> closed, with history logged at every step | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) rejects a submitted agreement and records the reason | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) rejects editing a non-draft agreement | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) rejects deleting a non-draft agreement, but allows deleting a draft one | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| agreements.regression.spec.ts | Agreements module (migrations 128-135) enforces tenant isolation: an agreement from another tenant is not visible | TypeError | TypeError: Cannot read properties of null (reading 'id') |
| scanner-action-authorization-13.21-phase7-patch.regression.spec.ts | Action Framework authorization patch (Migration 13.21 Phase 7) a real permission source reaches ActionExecutorService: manager (grants inventory.fulfill in the seed) succeeds | AssertionError | ForbiddenException: picking action requires permission "inventory.fulfill" |
| warehouse-branch-required.regression.spec.ts | warehouse branch_id required (Migration 13.1B) Test 1: warehouse creation without branch_id is rejected | AssertionError | JSON object requested, multiple (or no) rows returned |
| warehouse-branch-required.regression.spec.ts | warehouse branch_id required (Migration 13.1B) Test 2: warehouse creation with a valid branch_id succeeds | AssertionError | JSON object requested, multiple (or no) rows returned |
| warehouse-branch-required.regression.spec.ts | warehouse branch_id required (Migration 13.1B) Test 3: existing warehouses remain accessible after the constraint and backfill | AssertionError | JSON object requested, multiple (or no) rows returned |
| warehouse-branch-required.regression.spec.ts | warehouse branch_id required (Migration 13.1B) Test 4: inventory operations (stock movements, transfers, counts) remain unaffected by the constraint | AssertionError | JSON object requested, multiple (or no) rows returned |
| warehouse-branch-required.regression.spec.ts | warehouse branch_id required (Migration 13.1B) Test 5: branch_id relationship respects tenant isolation | AssertionError | JSON object requested, multiple (or no) rows returned |

**حدود التحقق:**
- القاعدة مشتركة وليست معزولة. عزلها يتطلب تعديل البنية المشتركة، وهو ممنوع.
- الـ Baseline ليس نسخة تاريخية دقيقة (انظر التحفظ أعلاه).
- **الخلاصة:** الإثبات هو تطابق تام لكل اختبار فاشل وسببه، مع عدم ارتباط استيرادي بكود المرحلة. هذا دليل قوي، لكنه **ليس إثباتًا قطعيًا معزولًا**.

### 12.3 أداء In-App (100 / 500 / 1000 موظف)
- **بيئة القياس:** قاعدة محلية معزولة، وPermissionsService الحقيقي بكاش بارد (أسوأ حالة).
- **التركيبة:**
  - أدوار مختلطة: مدير، وكاشير، ودور مخصص `PerfHost` بصلاحية booking.view.
  - فرعان، و10% من الموظفين بلا فرع.
- **الحمل:** 3 أحداث حجز متزامنة يعالجها 3 عمال بالتوازي.
- **الأداة:** قسم 9 في المواصفة، ويطبع سطر `BENCH`.

| الموظفون | صفوف الإرسال (كل القنوات) | صفوف In-App | أُرسل | مستبعد (بلا صلاحية) | fan-out | استعلامات fan-out | زمن الإرسال | استعلامات الإرسال | استعلام/صف | مللي ثانية/صف | CPU Node | حجم جدول الإرسال |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 100 | 240 | 171 | 135 | 36 | 21ms | 3 | 1.2s | 1,237 | 7.2 | 7.0 | 234ms | 1.4MB |
| 500 | 1,080 | 771 | 615 | 156 | 68ms | 3 | 5.9s | 5,559 | 7.2 | 7.7 | 1.45s | 4.8MB |
| 1000 | 2,130 | 1,521 | 1,215 | 306 | 114ms | 3 | 10.7s | 10,959 | 7.2 | 7.0 | 1.94s | 10.6MB |

- **التراكم (backlog):**
  - بعد fan-out: كل صفوف In-App معلقة (172 / 772 / 1,522).
  - بعد الإرسال: **0** في الأحجام الثلاثة.
  - تحت الحمل: عدد الإشعارات يساوي عدد المرسَل بالضبط، ولا إشعار لمستبعد.
- **الذاكرة:** تغيّر الـ heap أقل من 4MB في كل الأحجام.
- **الفهارس:**
  - الصفوف المستحقة تُقرأ عبر `idx_notification_dispatch_due` (Index Scan).
  - مرشحو `users` قرأهم المخطط بـ Seq Scan لأن الجدول صغير (1,008 صفوف). لم أُضِف فهرسًا عليه لأنه جدول مشترك.
- **التحليل:**
  - **fan-out:** خطي ورخيص، 3 استعلامات لكل دفعة، بلا N+1.
  - **الإرسال:** فيه N+1 فعلي، نحو 7.2 استعلام لكل صف In-App:
    - begin؛
    - فحص الوجود؛
    - حالة العضو؛
    - الصلاحيات (2–3 استعلامات)؛
    - الإدراج؛
    - finish.
  - الكلفة خطية تمامًا ولا تتدهور مع الحجم، نحو 7ms لكل صف.
  - **منشأة بألف موظف:** تحتاج نحو 3.5 ثانية من عمل عامل واحد لكل حدث حجز.
  - **الإيقاع:** الـ tick يعالج حتى 500 صف مستحق كل 10 ثوانٍ. إذا جاء حدث كل 4 ثوانٍ تقريبًا لمنشأة بألف موظف، يتأخر الإشعار لكنه لا يُفقد.
- **التخزين المؤقت:** لم يُضف أي كاش.
  - الموجود هو كاش أدوار PermissionsService القائم: 10 دقائق، ويُبطَل عند تعديل الدور.
  - هو نفس ما يطبّقه الـ API على الطلبات.
- **القرار:** لم أنفّذ أي تحسين، التزامًا بعدم التحسين المعماري غير الضروري.
  - الأداء مناسب كما هو حتى 500 موظف.
  - **مقترح يحتاج موافقتك** (لمنشآت الألف موظف بحجم أحداث عالٍ): تجميع صفوف الحدث الواحد في دفعة واحدة، مع جلب حالة الأعضاء والصلاحيات لكل مجموعة أدوار في استعلام واحد، وبقاء فحص الصلاحية وقت الإرسال كما هو.

### 12.4 ربط المغسلة
- لم يصل أي تأكيد من جلسة «برنامج المغسله»؛ فحصت الإشعارات اليوم ولم أجد شيئًا.
- لم يُعدَّل أي ملف من ملفاتها.
- البند 4 بكامل اختباراته ينتظر التأكيد.

### 12.5 نتائج الاختبارات (تشغيل فعلي 2026-11-30)
- **مواصفة الإشعارات:** 59/59. منها 5 اختبارات جديدة للمغسلة (#W)، و4 للأداء (قسم 9: 3 قياسات وفحص خطط).
- **مقارنة الانحدار:** 0 فروق (§12.2).
- **ملف جديد:** `src/database/migrations_pending/356_notification_wash_recovery.sql`.
- **ملفات معدّلة:**
  - المواصفة؛
  - هذا التقرير؛
  - STATUS.md؛
  - README الترحيلات المعلّقة.

