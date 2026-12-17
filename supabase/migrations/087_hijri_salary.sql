-- 087 — تنخواہ ہجری مہینے کے حساب سے (اختیاری، ہر مدرسے کی اپنی ترتیب)
-- کچھ مدارس تنخواہ اسلامی (ہجری) مہینوں کے حساب سے دیتے ہیں۔ عمومی ریکارڈ
-- میں اختیار آئے گا: تنخواہ کا مہینہ عیسوی یا ہجری۔ پہلے سے عیسوی رہے گا،
-- اس لیے موجودہ مدارس پر کوئی فرق نہیں پڑے گا۔
-- ہجری حالت میں تنخواہ کے ریکارڈ پر hijri_month (مثلاً 1447-06) لکھا
-- جائے گا؛ salary_month میں ادائیگی والے عیسوی مہینے کی قیمت رہے گی تاکہ
-- اخراجات، ماہانہ/سالانہ حساب اور بند مہینے کی جانچ ویسے ہی چلتی رہے۔
-- پرانی تنخواہوں کا hijri_month خالی رہے گا — وہ عیسوی ہی دکھائی دیں گی۔
-- یہ فائل دوبارہ بھی چلائی جا سکتی ہے۔

-- 1) عمومی ریکارڈ میں اختیار — عیسوی (پہلے سے) یا ہجری
alter table public.madrasa_profile
  add column if not exists salary_calendar text not null default 'gregorian'
  check (salary_calendar in ('gregorian', 'hijri'));

-- 2) تنخواہ کے ریکارڈ پر ہجری مہینہ (صرف ہجری حالت کی ادائیگیوں پر)
alter table public.salary_payments
  add column if not exists hijri_month text
  check (hijri_month is null or hijri_month ~ '^\d{4}-\d{2}$');

-- 3) ایک شخص، ایک مہینہ، ایک فعال ادائیگی — اب دونوں حسابوں کے لیے الگ الگ۔
-- پرانی شرط صرف salary_month پر تھی؛ ہجری حالت میں دو مختلف ہجری مہینوں
-- کی تنخواہ ایک ہی عیسوی مہینے میں دی جا سکتی ہے (مثلاً پچھلی رہ گئی اور
-- موجودہ)، اس لیے پرانی شرط ہٹا کر دو شرطیں لگائی جاتی ہیں:
--   عیسوی ریکارڈ (hijri_month خالی) — salary_month پر انوکھا
--   ہجری ریکارڈ — hijri_month پر انوکھا
-- منسوخ شدہ ادائیگی دوبارہ دی جا سکتی ہے (شرط صرف فعال پر ہے)۔
drop index if exists public.salary_payments_unique_active;
create unique index if not exists salary_payments_unique_active_gregorian
  on public.salary_payments (madrasa_id, person_type, person_id, salary_month)
  where status = 'active' and hijri_month is null;
create unique index if not exists salary_payments_unique_active_hijri
  on public.salary_payments (madrasa_id, person_type, person_id, hijri_month)
  where status = 'active' and hijri_month is not null;
