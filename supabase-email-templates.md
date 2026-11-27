# قوالب رسائل البريد الإلكتروني لمقهى كفاف (Supabase Email Templates)

مصممة بنفس هوية موقع **كفاف | KIFAF** الأصلية (**الكريمي الدافئ `#f4ebdd` / `#faf4ea`** + **العنابي العميق `#6e1f27`** + **الشعار الرسمي `icon-192.png`** + **الخط العربي `IBM Plex Sans Arabic`**):

1. افتح لوحة تحكم **Supabase** -> **`Authentication`** -> **`URL Configuration`** وتأكد أن **`Site URL`** مضبوط على رابط موقعك (مثلاً `https://kifaf.vercel.app` أو دومينك الخاص لاحقاً) حتى يظهر الشعار تلقائياً من `{{ .SiteURL }}/icon-192.png`.
2. افتح **`Authentication`** -> **`Email Templates`** وانسخ القالبين أدناه.

---

## 1. قالب تأكيد فتح الحساب برمز التحقق (`Confirm signup`)
- **Subject (عنوان الرسالة):** `رمز تفعيل حسابك في مقهى كفاف | KIFAF`
- **Body (كود HTML):**

```html
<div dir="rtl" style="background-color:#f4ebdd;color:#2b0f12;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;padding:36px 18px;text-align:center;">
  <div style="max-width:480px;margin:0 auto;background-color:#faf4ea;border:1px solid #d9c5b4;border-radius:18px;padding:34px 26px;">
    <img src="{{ .SiteURL }}/icon-192.png" alt="كفاف | KIFAF" width="68" height="68" style="display:block;margin:0 auto 14px;border-radius:16px;border:1px solid #d9c5b4;" />
    <div style="color:#6e1f27;font-size:13px;letter-spacing:1px;font-weight:600;margin-bottom:4px;">مقهى سحابي مختص</div>
    <h1 style="margin:0 0 14px;font-size:26px;color:#2b0f12;font-weight:700;">كفاف | KIFAF</h1>
    <div style="width:44px;height:2px;background-color:#6e1f27;margin:0 auto 20px;"></div>
    <p style="font-size:15px;line-height:1.75;color:#7d6558;margin:0 0 24px;">
      أهلاً بك في كفاف! لتوثيق بريدك الإلكتروني وتفعيل حسابك واستلام <strong style="color:#6e1f27;">20 نقطة ترحيبية</strong>، أدخل رمز التحقق التالي في الموقع:
    </p>
    <div style="background-color:#eadbc8;border:1px dashed #6e1f27;border-radius:14px;padding:18px;margin:0 auto 24px;max-width:260px;">
      <div style="font-size:12px;color:#7d6558;margin-bottom:6px;">رمز التحقق (صالح لمدة 10 دقائق)</div>
      <div dir="ltr" style="font-size:32px;font-weight:700;letter-spacing:8px;color:#6e1f27;">{{ .Token }}</div>
    </div>
    <p style="font-size:12.5px;line-height:1.6;color:#7d6558;margin:0;">
      إذا لم تقم بطلب فتح حساب في مقهى كفاف، يمكنك تجاهل هذه الرسالة بأمان.
    </p>
  </div>
</div>
```

---

## 2. قالب استعادة كلمة المرور (`Reset password`)
- **Subject (عنوان الرسالة):** `استعادة كلمة المرور لحسابك في مقهى كفاف | KIFAF`
- **Body (كود HTML):**

```html
<div dir="rtl" style="background-color:#f4ebdd;color:#2b0f12;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;padding:36px 18px;text-align:center;">
  <div style="max-width:480px;margin:0 auto;background-color:#faf4ea;border:1px solid #d9c5b4;border-radius:18px;padding:34px 26px;">
    <img src="{{ .SiteURL }}/icon-192.png" alt="كفاف | KIFAF" width="68" height="68" style="display:block;margin:0 auto 14px;border-radius:16px;border:1px solid #d9c5b4;" />
    <div style="color:#6e1f27;font-size:13px;letter-spacing:1px;font-weight:600;margin-bottom:4px;">استعادة الوصول لحسابك</div>
    <h1 style="margin:0 0 14px;font-size:26px;color:#2b0f12;font-weight:700;">كفاف | KIFAF</h1>
    <div style="width:44px;height:2px;background-color:#6e1f27;margin:0 auto 20px;"></div>
    <p style="font-size:15px;line-height:1.75;color:#7d6558;margin:0 0 22px;">
      تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في مقهى كفاف. يمكنك إدخال رمز التحقق التالي مباشرة في الموقع:
    </p>
    <div style="background-color:#eadbc8;border:1px dashed #6e1f27;border-radius:14px;padding:18px;margin:0 auto 22px;max-width:260px;">
      <div style="font-size:12px;color:#7d6558;margin-bottom:6px;">رمز استعادة كلمة المرور</div>
      <div dir="ltr" style="font-size:32px;font-weight:700;letter-spacing:8px;color:#6e1f27;">{{ .Token }}</div>
    </div>
    <p style="font-size:14px;color:#7d6558;margin:0 0 18px;">أو الضغط على الزر أدناه لفتح صفحة تعيين كلمة المرور الجديدة:</p>
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;background-color:#6e1f27;color:#faf4ea;text-decoration:none;font-weight:600;font-size:15px;padding:13px 28px;border-radius:999px;margin-bottom:24px;">
      تعيين كلمة مرور جديدة
    </a>
    <p style="font-size:12.5px;line-height:1.6;color:#7d6558;margin:0;">
      نقاطك وطلباتك محفوظة بأمان. إذا لم تطلب استعادة كلمة المرور، فتجاهل هذه الرسالة ولن يتغير شيء في حسابك.
    </p>
  </div>
</div>
```
