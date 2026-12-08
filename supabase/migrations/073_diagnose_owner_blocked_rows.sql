-- ============================================================
-- جانچ 073 — مالک کے کھاتے پر کیا بند ہے (ایک ہی فہرست، صرف دیکھنا)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- یہ فائل کچھ نہیں بدلتی — صرف ایک فہرست دکھاتی ہے۔
--
-- پس منظر: مرمت 071 کے بعد مالک کو نام/لوگو/عملہ واپس مل گئے، مگر
-- آمدنی اور اخراجات اسے نہیں دکھ رہے جبکہ عملے کو دکھ رہے ہیں۔
-- آمدنی کے صفحے اجازت سے فلٹر ہوتے ہیں: user_permissions میں
-- allowed=false والی قطار ہو تو وہ ماڈیول بند، user_sections میں
-- allowed=false والی قطار ہو تو وہ شعبہ بند۔ قطار نہ ہو تو سب کھلا۔
-- یہ ایک فہرست دونوں ٹیبلوں کی بند والی قطاریں دکھاتی ہے — صرف اسی
-- مدرسے کے صارفین کی (مالک + عملہ)۔ اگر فہرست خالی ہو تو مالک کے
-- کھاتے پر کچھ بند نہیں — پھر وجہ کوئی اور ہوگی۔ اگر مالک کا Gmail
-- کسی قطار میں نظر آئے تو وہی قطاریں مجرم ہیں — تصویر بھیج دیں۔
-- ============================================================

select au.email, au.member_type, 'module' as kind, up.module as name
from public.user_permissions up
join public.approved_users au on lower(au.email) = lower(up.user_email)
where up.allowed = false
  and au.assigned_madrasa_id in (
    select (a.details ->> 'old_madrasa_id')::uuid
    from public.audit_log a
    where a.action = 'workspace_created'
      and a.created_at >= '2026-12-01'
  )
union all
select au.email, au.member_type, 'section' as kind, us.section as name
from public.user_sections us
join public.approved_users au on lower(au.email) = lower(us.user_email)
where us.allowed = false
  and au.assigned_madrasa_id in (
    select (a.details ->> 'old_madrasa_id')::uuid
    from public.audit_log a
    where a.action = 'workspace_created'
      and a.created_at >= '2026-12-01'
  )
order by 1, 3, 4;
