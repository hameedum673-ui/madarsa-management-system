-- ============================================================
-- جانچ 072 — مالک کو آمدنی/اخراجات کیوں نہیں دکھ رہے (صرف دیکھنا)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- یہ فائل کچھ نہیں بدلتی — صرف تین فہرستیں دکھاتی ہے۔
--
-- پس منظر: مرمت 071 کے بعد مالک کو نام/لوگو/عملہ واپس مل گئے، مگر
-- آمدنی اور اخراجات اسے نہیں دکھ رہے جبکہ عملے کو دکھ رہے ہیں۔
-- آمدنی کے صفحے شعبے اور ماڈیول کی اجازت سے فلٹر ہوتے ہیں:
--   * user_permissions میں allowed=false والی قطار ہو تو وہ ماڈیول بند؛
--   * user_sections میں allowed=false والی قطار ہو تو وہ شعبہ بند؛
--   * قطار نہ ہو تو سب کھلا (مالک کو ویسے بھی سب کچھ ملنا چاہیے)۔
-- اس لیے پہلے یہ دیکھنا ہے کہ مالک کے کھاتے پر کوئی بند والی قطار تو
-- نہیں لگی ہوئی۔ نیچے کی فہرستوں میں مالک کا Gmail نظر آئے تو وہی
-- قطاریں مجرم ہیں — ان کی تصویر بھیج دیں، مرمت اس کے بعد لکھوں گا۔
-- ============================================================

-- 1) کن صارفین کے ماڈیول بند ہیں (income/expenses/monthly/yearly وغیرہ)
select user_email, module, allowed
from public.user_permissions
where allowed = false
order by user_email, module;

-- 2) کن صارفین کے شعبے بند ہیں (banin/banat)
select user_email, section, allowed
from public.user_sections
where allowed = false
order by user_email, section;

-- 3) متاثرہ مدرسے کے صارفین کون ہیں (مالک + عملہ — عملے کا Gmail بھی اسی سے ملے گا)
select au.email, au.member_type, au.status
from public.approved_users au
where au.assigned_madrasa_id in (
  select (a.details ->> 'old_madrasa_id')::uuid
  from public.audit_log a
  where a.action = 'workspace_created'
    and a.created_at >= '2026-12-01'
)
order by au.member_type, au.email;
