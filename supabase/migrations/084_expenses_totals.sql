-- ============================================================
-- مرحلہ 084 — رفتار: اخراجات کا کل خرچ ایک سوال میں
-- (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 083 چل چکی ہوں، پھر یہ فائل چلائیں۔
--
-- مسئلہ: اخراجات کا صفحہ "کل خرچ" نکالنے کے لیے فلٹر شدہ ساری
-- قطاریں سرور پر منگوا کر وہاں جمع کرتا تھا — خاص طور پر "سب"
-- (سارے مہینے) چننے پر قطاریں بڑھتی جاتی ہیں اور Cloudflare کا
-- مفت سرور (10ms CPU) بھاری پڑ کر Error 1102 دے سکتا ہے۔
-- حل: ایک نیا صرف پڑھنے والا فنکشن get_expenses_total() جو مجموعہ
-- ڈیٹا بیس کے اندر ہی نکال کر صرف ایک عدد واپس کرتا ہے — وہی
-- طریقہ جو آمدنی کے مجموعوں کے لیے مرحلہ 083 میں تھا۔
--
-- اصول بالکل پرانے والے ہیں، کچھ نہیں بدلتا:
--   * صرف اپنے مدرسے کا ریکارڈ (my_madrasa_id)
--   * صرف فعال (active) خرچ — منسوخ شامل نہیں
--   * مہینہ دیا ہو تو صرف اسی مہینے کا خرچ؛ مہینہ خالی (null) ہو
--     تو سارے مہینے ("سب")
--   * شعبہ دیا ہو تو صرف اسی شعبے کا خرچ (جیسے صفحے پر ہوتا تھا)؛
--     شعبہ خالی (null) ہو تو اجازت والے دونوں شعبے
--     (my_section_allowed — شعبہ خالی والی پرانی قطار بنات مانی
--     جائے گی، جیسے کوڈ میں پہلے سے ہوتا تھا)
-- کوڈ میں پرانا رستہ حفاظتی جال کے طور پر باقی ہے — اگر یہ
-- migration نہ چلی ہو تو صفحہ پرانے طریقے سے ویسے ہی چلے گا۔
-- کوئی ڈیٹا نہیں بدلے گا، کچھ حذف نہیں ہوگا۔ دوبارہ چلانے پر بھی ٹھیک۔
-- ============================================================

create or replace function public.get_expenses_total(
  p_month text default null,
  p_section text default null
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(e.amount), 0)::bigint
  from public.expenses e
  where e.madrasa_id = public.my_madrasa_id()
    and e.status = 'active'
    and (
      p_month is null
      or (
        e.expense_date >= (p_month || '-01')::date
        and e.expense_date < ((p_month || '-01')::date + interval '1 month')
      )
    )
    and (p_section is null or e.section = p_section)
    and public.my_section_allowed(coalesce(e.section, 'banat'))
$$;

grant execute on function public.get_expenses_total(text, text) to authenticated;

-- فہرست اور مجموعہ دونوں کے لیے: مدرسہ + تاریخ کے حساب سے تلاش تیز ہو
create index if not exists expenses_madrasa_date_idx
  on public.expenses (madrasa_id, expense_date desc)
  include (amount, section, status);
