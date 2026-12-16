-- ============================================================
-- مرحلہ 083 — رفتار: آمدنی کے مجموعے ایک سوال میں
-- (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 082 چل چکی ہوں، پھر یہ فائل چلائیں۔
--
-- مسئلہ: آمدنی کا صفحہ (آمدنی کا ریکارڈ) ہر بار فیس، زکوٰۃ، عشر،
-- عطیات اور اخراجات کی ساری قطاریں سرور پر منگوا کر وہاں جمع کرتا
-- تھا۔ قطاریں بڑھتی جائیں تو Cloudflare کا مفت سرور (10ms CPU)
-- بھاری پڑ کر Error 1102 دے سکتا ہے۔
-- حل: ایک نیا صرف پڑھنے والا فنکشن get_income_totals() جو مجموعے
-- ڈیٹا بیس کے اندر ہی نکال کر صرف چھ عدد واپس کرتا ہے — وہی طریقہ
-- جو ڈیش بورڈ کی گنتیوں کے لیے مرحلہ 050 میں تھا۔
--
-- اصول بالکل پرانے والے ہیں، کچھ نہیں بدلتا:
--   * صرف اپنے مدرسے کا ریکارڈ (my_madrasa_id)
--   * صرف اجازت والے شعبے (بنین/بنات) کا ریکارڈ
--     (my_section_allowed) — شعبہ خالی ہو تو بنات مانا جائے گا،
--     جیسے کوڈ میں پہلے سے ہوتا تھا
--   * صرف فعال (active) ریکارڈ — منسوخ شامل نہیں
--   * زکوٰۃ/عشر میں صرف وصولی (kind = 'received')
--   * فیس کا شعبہ طالب علم کے ریکارڈ سے آئے گا
--   * جس مد کی اجازت نہیں، اس کا مجموعہ null آئے گا
--     (my_module_allowed) — صفحے پر بھی وہی مد چھپی رہتی ہے
-- کوڈ میں پرانا رستہ حفاظتی جال کے طور پر باقی ہے — اگر یہ
-- migration نہ چلی ہو تو صفحہ پرانے طریقے سے ویسے ہی چلے گا۔
-- کوئی ڈیٹا نہیں بدلے گا، کچھ حذف نہیں ہوگا۔ دوبارہ چلانے پر بھی ٹھیک۔
-- ============================================================

create or replace function public.get_income_totals()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select
      public.my_madrasa_id() as madrasa_id,
      public.my_section_allowed('banin') as banin_allowed,
      public.my_section_allowed('banat') as banat_allowed,
      public.my_module_allowed('income') as income_allowed,
      public.my_module_allowed('zakat') as zakat_allowed,
      public.my_module_allowed('ushr') as ushr_allowed,
      public.my_module_allowed('donations') as donations_allowed
  )
  select jsonb_build_object(
    -- فیس: مجموعہ + رسیدوں کی گنتی (شعبہ طالب علم سے)
    'fees_total', case when me.income_allowed then (
      select coalesce(sum(f.amount), 0)::bigint
      from public.fee_payments f
      left join public.students s
        on s.id = f.student_id
       and s.madrasa_id = f.madrasa_id
      where f.madrasa_id = me.madrasa_id
        and f.status = 'active'
        and (
          (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
        )
    ) end,
    'fees_count', case when me.income_allowed then (
      select count(*)::bigint
      from public.fee_payments f
      left join public.students s
        on s.id = f.student_id
       and s.madrasa_id = f.madrasa_id
      where f.madrasa_id = me.madrasa_id
        and f.status = 'active'
        and (
          (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
        )
    ) end,
    -- زکوٰۃ: صرف وصولی
    'zakat_total', case when me.zakat_allowed then (
      select coalesce(sum(z.amount), 0)::bigint
      from public.zakat_records z
      where z.madrasa_id = me.madrasa_id
        and z.status = 'active'
        and z.kind = 'received'
        and (
          (coalesce(z.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(z.section, 'banat') = 'banat' and me.banat_allowed)
        )
    ) end,
    -- عشر: صرف وصولی
    'ushr_total', case when me.ushr_allowed then (
      select coalesce(sum(u.amount), 0)::bigint
      from public.ushr_records u
      where u.madrasa_id = me.madrasa_id
        and u.status = 'active'
        and u.kind = 'received'
        and (
          (coalesce(u.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(u.section, 'banat') = 'banat' and me.banat_allowed)
        )
    ) end,
    -- عطیات و صدقات
    'donations_total', case when me.donations_allowed then (
      select coalesce(sum(d.amount), 0)::bigint
      from public.donations d
      where d.madrasa_id = me.madrasa_id
        and d.status = 'active'
        and (
          (coalesce(d.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(d.section, 'banat') = 'banat' and me.banat_allowed)
        )
    ) end,
    -- اخراجات: موجودہ باقی نکالنے کے لیے ہمیشہ چاہئیں
    -- (صفحے پر پہلے بھی ہمیشہ منگوائے جاتے تھے)
    'expenses_total', (
      select coalesce(sum(e.amount), 0)::bigint
      from public.expenses e
      where e.madrasa_id = me.madrasa_id
        and e.status = 'active'
        and (
          (coalesce(e.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(e.section, 'banat') = 'banat' and me.banat_allowed)
        )
    )
  )
  from me
$$;

grant execute on function public.get_income_totals() to authenticated;
