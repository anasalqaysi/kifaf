# AGENTS.md — دليل بنية وقواعد مشروع كفاف (`kifaf`)

هذا الدليل يوضح تنظيم المشروع وقواعد العمل للمطورين والوكلاء الآليين للحفاظ على نظافة الكود واستقراره.

## هيكلية المجلدات (Folder Structure & Separation of Concerns)

- `supabase/`
  - `schema.sql`: مخطط جداول PostgreSQL وسياسات RLS.
  - `email-templates/`: قوالب HTML لإيميلات تأكيد التسجيل واستعادة كلمة المرور.
- `src/pages/`: صفحات التطبيق المستقلة (`Home.jsx`, `Account.jsx`, `AccountOrderCards.jsx`, `OrderTracking.jsx`, `ProductCard.jsx`, `ResetPassword.jsx`).
- `src/components/`: مكونات الواجهة المشتركة (`CartDrawer.jsx`, `Checkout.jsx`, `DirectCheckout.jsx`, `CheckoutShared.jsx`, `CheckoutAuthModal.jsx`, `AuthShared.jsx`, `DeliveryMap.jsx`, `FloatingActiveOrderBar.jsx`, `ForceChangePasswordModal.jsx`, `InAppPushNotificationToast.jsx`, `NumInput.jsx`, `ResponsiveTable.jsx`, `icons.jsx`, `useOverlay.js`).
- `src/admin/`: صفحات ومكونات لوحة التحكم (`AdminShared.jsx`, `Dashboard.jsx`, `Orders.jsx`, `Products.jsx`, `ProductImagesUploader.jsx`, `ProductAddonsEditor.jsx`, `Inventory.jsx`, `Preparations.jsx`, `RecipesManager.jsx`, `RecipeEditor.jsx`, `CostBreakdown.jsx`, `DeliveryZonesManager.jsx`, `Customers.jsx`, `Coupons.jsx`, `Settings.jsx`).
- `src/store/`: طبقة الحالة والبيانات مقسّمة حسب المسؤولية:
  - `StoreContext.jsx`: موفر السياق العام `StoreProvider` و`useStore` ومكوّن `money`.
  - `seed.js`: البيانات الأولية وتحميل قاعدة البيانات المحلية.
  - `mappers.js`: محولات البيانات بين صيغة Supabase وصيغة التطبيق.
  - `helpers.js`: دوال مساعدة مشتركة (`uid`, `computeSessionProof`, `STATUSES`, `safeSb`).
  - `useSupabaseSync.js`: المزامنة الحية (`Realtime` + `Poller`).
  - `useAuthActions.js`: المصادقة، تسجيل الدخول عبر Google وOTP، وتحديث/استعادة كلمة المرور.
  - `useOrderActions.js`: الكوبونات، تأكيد الطلبات، خصم المخزون، وإدارة حالة الطلب.
  - `useAdminActions.js`: عمليات الإدارة (CRUD، الإعدادات، النطاقات، الدفع، الإشعارات).
- `src/utils/`: الأدوات والمنطق الصافي المستقل (`pricing.js`, `costing.js`, `inventory.js`, `imageUpload.js`, `deliveryZones.js`, `paymentMethods.js`, `cryptoUtils.js`, `phoneUtils.js`, `orderNotes.js`, `orderPersistence.js`, `orderStatus.js`, `orderStatusTransition.js`, `legalPolicies.jsx`, `notifications.js`, `audio.js`, `chimePresets.js`, `preorder.js`, `productHelpers.js`).
- `src/styles/`: ملفات CSS (`index.css`, `responsive.css`, `sunlitTheme.css`, `checkout.css`, `directCheckout.css`).
- `src/tests/`: جميع اختبارات الوحدة (`*.test.js`).

## نقاط الدخول الخفيفة (Thin Entrypoints)
يجب إبقاء ملفات الجذر داخل `src/` خفيفة وعدم تكديس المنطق بداخلها:
- `src/App.jsx`: التوجيه الرئيسي و`AppErrorBoundary`.
- `src/Layout.jsx`: الهيكل العام (الهيدر، الفوتر، التنقل، ومراقبة الإشعارات).
- `src/Admin.jsx`: غلاف لوحة الإدارة وتنبيهات الطلبات الجديدة والمسارات الفرعية.
- `src/Pages.jsx` و`src/store.jsx`: نقاط إعادة تصدير (`barrel`) تحافظ على توافق المسارات.

## التحقق الإلزامي قبل أي Push
يجب نجاح جميع الفحوصات التالية بدون أي تحذير أو خطأ:
1. فحص الجودة: `npm run lint` (أو `.\node_modules\.bin\oxlint`) — النتيجة المطلوبة: `0 warnings and 0 errors`.
2. اختبارات الوحدة: `npm test` (أو `node --test src/tests/*.test.js`) — نجاح جميع الاختبارات (52/52).
3. بناء الإنتاج: `npm run build` (أو `.\node_modules\.bin\vite build`).

## قواعد الأمان وسلامة البيانات
- لا ترفع ملف `.env` أو أي مفاتيح سرية إلى المستودع.
- حافظ على تجزئة كلمات المرور (`hashPassword` / `verifyPassword`) والتحقق من جلسة الإدارة (`computeSessionProof`) وعدم إضعاف سياسات Supabase RLS.
- أبقِ مجلد `output/` غير متتبع ولا تضفه إلى Git.
