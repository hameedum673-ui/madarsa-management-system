-- ============================================================
-- مرحلہ 085 — رفتار: رپورٹ صفحوں کے مجموعے ایک سوال میں
-- (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 084 چل چکی ہوں، پھر یہ فائل چلائیں۔
-- (خاص طور پر 079 فیس رعایت — get_reports_summary اسی کالم کو پڑھتا ہے)
--
-- مسئلہ: رپورٹس، ماہانہ حسابات، سالانہ حسابات، مالیاتی رپورٹس اور
-- سال کی رپورٹ — یہ پانچ صفحے مجموعے نکالنے کے لیے ساری قطاریں
-- سرور پر منگوا کر وہاں جمع/گنتے تھے۔ قطاریں بڑھتی جائیں تو
-- Cloudflare کا مفت سرور (10ms CPU) بھاری پڑ کر Error 1102 دے سکتا
-- ہے۔ حل: چار نئے صرف پڑھنے والے فنکشن جو مجموعے ڈیٹا بیس کے اندر
-- ہی نکال کر صرف عدد واپس کرتے ہیں — وہی طریقہ جو آمدنی کے لیے
-- مرحلہ 083 اور اخراجات کے لیے مرحلہ 084 میں تھا:
--   1) get_finance_report()      — ماہانہ/سالانہ/مالیاتی/رپورٹس کا
--                                  مالی خلاصہ (فیس، عطیات، زکوٰۃ،
--                                  عشر، اخراجات، مد وار خرچ،
--                                  منسوخ نمبر، مہینہ وار)
--   2) get_balance_before()      — مہینے سے پہلے کا بقیہ (ابتدائی)
--   3) get_reports_summary()     — رپورٹس صفحے کی گنتیاں (طلبہ،
--                                  اساتذہ/عملہ، حاضری، امتحانات،
--                                  بقایا، اطلاعات/دستاویزات)
--   4) get_year_report_counts()  — سال کی رپورٹ کی گنتیاں
--
-- اصول بالکل پرانے والے ہیں، کچھ نہیں بدلتا:
--   * صرف اپنے مدرسے کا ریکارڈ (my_madrasa_id)
--   * صرف اجازت والے شعبے (بنین/بنات) کا ریکارڈ
--     (my_section_allowed) — شعبہ خالی ہو تو بنات مانا جائے گا،
--     جیسے کوڈ میں پہلے سے ہوتا تھا؛ چنا ہوا شعبہ دیا ہو تو صرف وہی
--   * صرف فعال (active) ریکارڈ مجموعوں میں — منسوخ صرف نمبروں کی
--     فہرست میں آتے ہیں (جیسے پہلے دکھتے تھے)
--   * زکوٰۃ/عشر میں صرف وصولی (kind = 'received') — وکالت کا اصول
--   * فیس کا شعبہ طالب علم کے ریکارڈ سے آئے گا
--   * فیس کی تاریخ کا اصول صفحے والا ہی ہے: ماہانہ/سالانہ/رپورٹس
--     میں فیس کا مہینہ (fee_month)، مالیاتی رپورٹ میں ادائیگی کی
--     تاریخ (payment_date) — p_fee_by سے چنا جاتا ہے
-- کوڈ میں پرانا رستہ حفاظتی جال کے طور پر باقی ہے — اگر یہ
-- migration نہ چلی ہو تو صفحے پرانے طریقے سے ویسے ہی چلیں گے۔
-- کوئی ڈیٹا نہیں بدلے گا، کچھ حذف نہیں ہوگا۔ دوبارہ چلانے پر بھی ٹھیک۔
-- ============================================================

-- ------------------------------------------------------------
-- 1) مالی خلاصہ — مدت [p_from, p_to) یعنی p_from شامل، p_to نہیں
--    p_fee_by = 'fee_month'        → فیس اسی مہینے کی (fee_month برابر)
--    p_fee_by = 'fee_month_prefix' → فیس اسی سال کی (fee_month سال سے شروع)
--    p_fee_by = 'payment_date'     → فیس ادائیگی کی تاریخ سے
--    p_voided  = true → منسوخ رسید/واؤچر نمبر بھی آئیں گے
--    p_by_month = true → مہینہ وار آمدنی/خرچ بھی آئے گا (سالانہ)
-- ------------------------------------------------------------
create or replace function public.get_finance_report(
  p_from date,
  p_to date,
  p_fee_by text default 'fee_month',
  p_section text default null,
  p_voided boolean default false,
  p_by_month boolean default false
)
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
      public.my_section_allowed('banat') as banat_allowed
  ),
  fees_f as (
    select f.amount, f.fee_month, f.receipt_number, f.status
    from public.fee_payments f
    left join public.students s
      on s.id = f.student_id
     and s.madrasa_id = f.madrasa_id
    cross join me
    where f.madrasa_id = me.madrasa_id
      and f.status in ('active', 'voided')
      and (
        (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(s.section, 'banat') = p_section)
      and (
        case p_fee_by
          when 'payment_date'
            then f.payment_date >= p_from and f.payment_date < p_to
          when 'fee_month_prefix'
            then f.fee_month like to_char(p_from, 'YYYY') || '-%'
          else f.fee_month = to_char(p_from, 'YYYY-MM')
        end
      )
  ),
  donations_f as (
    select d.amount, d.donation_date, d.receipt_number, d.status
    from public.donations d
    cross join me
    where d.madrasa_id = me.madrasa_id
      and d.status in ('active', 'voided')
      and d.donation_date >= p_from and d.donation_date < p_to
      and (
        (coalesce(d.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(d.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(d.section, 'banat') = p_section)
  ),
  expenses_f as (
    select e.amount, e.category, e.expense_date, e.voucher_number, e.status
    from public.expenses e
    cross join me
    where e.madrasa_id = me.madrasa_id
      and e.status in ('active', 'voided')
      and e.expense_date >= p_from and e.expense_date < p_to
      and (
        (coalesce(e.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(e.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(e.section, 'banat') = p_section)
  ),
  zakat_f as (
    select z.amount, z.kind, z.record_date, z.receipt_number, z.status
    from public.zakat_records z
    cross join me
    where z.madrasa_id = me.madrasa_id
      and z.status in ('active', 'voided')
      and z.record_date >= p_from and z.record_date < p_to
      and (
        (coalesce(z.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(z.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(z.section, 'banat') = p_section)
  ),
  ushr_f as (
    select u.amount, u.kind, u.record_date, u.receipt_number, u.status
    from public.ushr_records u
    cross join me
    where u.madrasa_id = me.madrasa_id
      and u.status in ('active', 'voided')
      and u.record_date >= p_from and u.record_date < p_to
      and (
        (coalesce(u.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(u.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(u.section, 'banat') = p_section)
  )
  select jsonb_build_object(
    'fees_total', (select coalesce(sum(amount), 0)::bigint
                   from fees_f where status = 'active'),
    'fees_count', (select count(*)::bigint
                   from fees_f where status = 'active'),
    'donations_total', (select coalesce(sum(amount), 0)::bigint
                        from donations_f where status = 'active'),
    'donations_count', (select count(*)::bigint
                        from donations_f where status = 'active'),
    'zakat_received', (select coalesce(sum(amount), 0)::bigint
                       from zakat_f
                       where status = 'active' and kind = 'received'),
    'ushr_received', (select coalesce(sum(amount), 0)::bigint
                      from ushr_f
                      where status = 'active' and kind = 'received'),
    'expenses_total', (select coalesce(sum(amount), 0)::bigint
                       from expenses_f where status = 'active'),
    'expenses_count', (select count(*)::bigint
                       from expenses_f where status = 'active'),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category', c.category, 'total', c.total))
      from (
        select category, sum(amount)::bigint as total
        from expenses_f where status = 'active'
        group by category
      ) c
    ), '[]'::jsonb),
    -- منسوخ نمبر — ترتیب پرانی والی: فیس، اخراجات، عطیات، زکوٰۃ، عشر
    'voided_numbers', case when p_voided then coalesce((
      select jsonb_agg(v.n)
      from (
        select receipt_number as n from fees_f
          where status = 'voided' and receipt_number <> ''
        union all
        select voucher_number from expenses_f
          where status = 'voided' and voucher_number <> ''
        union all
        select receipt_number from donations_f
          where status = 'voided' and receipt_number <> ''
        union all
        select receipt_number from zakat_f
          where status = 'voided' and receipt_number <> ''
        union all
        select receipt_number from ushr_f
          where status = 'voided' and receipt_number <> ''
      ) v
    ), '[]'::jsonb) else '[]'::jsonb end,
    -- مہینہ وار (سالانہ صفحہ): فیس fee_month سے، باقی تاریخ کے مہینے سے
    'by_month', case when p_by_month then coalesce((
      select jsonb_agg(jsonb_build_object(
               'month', m.month, 'fees', m.fees,
               'donations', m.donations, 'zakat', m.zakat,
               'ushr', m.ushr, 'expenses', m.expenses))
      from (
        select month,
               sum(fees)::bigint as fees,
               sum(donations)::bigint as donations,
               sum(zakat)::bigint as zakat,
               sum(ushr)::bigint as ushr,
               sum(expenses)::bigint as expenses
        from (
          select fee_month as month, amount as fees,
                 0 as donations, 0 as zakat, 0 as ushr, 0 as expenses
          from fees_f where status = 'active'
          union all
          select to_char(donation_date, 'YYYY-MM'), 0, amount, 0, 0, 0
          from donations_f where status = 'active'
          union all
          select to_char(record_date, 'YYYY-MM'), 0, 0, amount, 0, 0
          from zakat_f where status = 'active' and kind = 'received'
          union all
          select to_char(record_date, 'YYYY-MM'), 0, 0, 0, amount, 0
          from ushr_f where status = 'active' and kind = 'received'
          union all
          select to_char(expense_date, 'YYYY-MM'), 0, 0, 0, 0, amount
          from expenses_f where status = 'active'
        ) rows_m
        group by month
      ) m
    ), '[]'::jsonb) else '[]'::jsonb end
  )
$$;

grant execute on function public.get_finance_report(
  date, date, text, text, boolean, boolean) to authenticated;

-- ------------------------------------------------------------
-- 2) مہینے سے پہلے کا بقیہ (ابتدائی بقیہ)
--    = پہلے کی فیس (fee_month سے) + عطیات + زکوٰۃ وصولی
--      + عشر وصولی − پہلے کے اخراجات (تاریخ سے)
-- ------------------------------------------------------------
create or replace function public.get_balance_before(
  p_month text,
  p_section text default null
)
returns bigint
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
      (p_month || '-01')::date as month_start
  )
  select (
    (select coalesce(sum(f.amount), 0)::bigint
     from public.fee_payments f
     left join public.students s
       on s.id = f.student_id
      and s.madrasa_id = f.madrasa_id
     cross join me
     where f.madrasa_id = me.madrasa_id
       and f.status = 'active'
       and f.fee_month < p_month
       and (
         (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
         or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
       )
       and (p_section is null or coalesce(s.section, 'banat') = p_section))
    + (select coalesce(sum(d.amount), 0)::bigint
       from public.donations d
       cross join me
       where d.madrasa_id = me.madrasa_id
         and d.status = 'active'
         and d.donation_date < me.month_start
         and (
           (coalesce(d.section, 'banat') = 'banin' and me.banin_allowed)
           or (coalesce(d.section, 'banat') = 'banat' and me.banat_allowed)
         )
         and (p_section is null or coalesce(d.section, 'banat') = p_section))
    + (select coalesce(sum(z.amount), 0)::bigint
       from public.zakat_records z
       cross join me
       where z.madrasa_id = me.madrasa_id
         and z.status = 'active'
         and z.kind = 'received'
         and z.record_date < me.month_start
         and (
           (coalesce(z.section, 'banat') = 'banin' and me.banin_allowed)
           or (coalesce(z.section, 'banat') = 'banat' and me.banat_allowed)
         )
         and (p_section is null or coalesce(z.section, 'banat') = p_section))
    + (select coalesce(sum(u.amount), 0)::bigint
       from public.ushr_records u
       cross join me
       where u.madrasa_id = me.madrasa_id
         and u.status = 'active'
         and u.kind = 'received'
         and u.record_date < me.month_start
         and (
           (coalesce(u.section, 'banat') = 'banin' and me.banin_allowed)
           or (coalesce(u.section, 'banat') = 'banat' and me.banat_allowed)
         )
         and (p_section is null or coalesce(u.section, 'banat') = p_section))
    - (select coalesce(sum(e.amount), 0)::bigint
       from public.expenses e
       cross join me
       where e.madrasa_id = me.madrasa_id
         and e.status = 'active'
         and e.expense_date < me.month_start
         and (
           (coalesce(e.section, 'banat') = 'banin' and me.banin_allowed)
           or (coalesce(e.section, 'banat') = 'banat' and me.banat_allowed)
         )
         and (p_section is null or coalesce(e.section, 'banat') = p_section))
  )
  from me
$$;

grant execute on function public.get_balance_before(text, text)
  to authenticated;

-- ------------------------------------------------------------
-- 3) رپورٹس صفحے کی گنتیاں
--    p_today = آج کی تاریخ، p_month = موجودہ مہینہ (بقایا کے لیے)
-- ------------------------------------------------------------
create or replace function public.get_reports_summary(
  p_today date,
  p_month text,
  p_section text default null
)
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
      public.my_section_allowed('banat') as banat_allowed
  ),
  students_f as (
    select s.id, s.department, s.status, s.section, s.class_name,
           s.fee_discount
    from public.students s
    cross join me
    where s.madrasa_id = me.madrasa_id
      and (
        (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
        or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
      )
      and (p_section is null or coalesce(s.section, 'banat') = p_section)
  )
  select jsonb_build_object(
    'students_active', (select count(*)::bigint from students_f
                        where status = 'active'),
    'students_withdrawn', (select count(*)::bigint from students_f
                           where status = 'withdrawn'),
    'active_by_department', coalesce((
      select jsonb_agg(jsonb_build_object(
               'department', c.department, 'count', c.n))
      from (
        select department, count(*)::bigint as n
        from students_f where status = 'active'
        group by department
      ) c
    ), '[]'::jsonb),
    -- شعبہ وار طلبہ خلاصہ کی گنتیاں (جماعت کا نام ویسا ہی جیسا لکھا ہے؛
    -- خالی جگہیں کاٹنا اور "—" لگانا کوڈ میں پہلے جیسا ہی ہوتا ہے)
    'strength_counts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'department', c.department, 'class_name', c.class_name,
               'section', c.section, 'count', c.n))
      from (
        select department, class_name, section, count(*)::bigint as n
        from students_f where status = 'active'
        group by department, class_name, section
      ) c
    ), '[]'::jsonb),
    -- بقایا والے طلبہ: فعال، قابلِ ادا فیس صفر سے زیادہ (شیڈول میں
    -- جماعت کی الگ رقم ہو تو وہی، ورنہ شعبے کی؛ رعایت منہا)، اور اس
    -- مہینے کی فعال فیس رسید نہ ہو
    'arrears_count', (
      select count(*)::bigint
      from students_f s
      cross join me
      left join public.fee_schedule cs
        on cs.madrasa_id = me.madrasa_id
       and cs.status = 'active'
       and cs.department = s.department
       and coalesce(s.class_name, '') <> ''
       and cs.class_name = s.class_name
      left join public.fee_schedule ds
        on ds.madrasa_id = me.madrasa_id
       and ds.status = 'active'
       and ds.department = s.department
       and ds.class_name = ''
      where s.status = 'active'
        and greatest(0, coalesce(cs.amount, ds.amount)
                        - greatest(0, coalesce(s.fee_discount, 0))) > 0
        and not exists (
          select 1 from public.fee_payments f
          where f.madrasa_id = me.madrasa_id
            and f.student_id = s.id
            and f.fee_month = p_month
            and f.status = 'active'
        )
    ),
    'teachers_active', (
      select count(*)::bigint
      from public.teachers tr
      cross join me
      where tr.madrasa_id = me.madrasa_id
        and tr.status = 'active'
        and (
          (coalesce(tr.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(tr.section, 'banat') = 'banat' and me.banat_allowed)
        )
        and (p_section is null or coalesce(tr.section, 'banat') = p_section)
    ),
    'staff_active', (
      select count(*)::bigint
      from public.staff st
      cross join me
      where st.madrasa_id = me.madrasa_id
        and st.status = 'active'
        and (
          (coalesce(st.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(st.section, 'banat') = 'banat' and me.banat_allowed)
        )
        and (p_section is null or coalesce(st.section, 'banat') = p_section)
    ),
    'att_students', (
      select jsonb_build_object(
        'present', count(*) filter (where a.status = 'present'),
        'absent', count(*) filter (where a.status = 'absent'),
        'leave', count(*) filter (where a.status = 'leave'),
        'sick', count(*) filter (where a.status = 'sick'))
      from public.student_attendance a
      left join public.students s
        on s.id = a.student_id
       and s.madrasa_id = a.madrasa_id
      cross join me
      where a.madrasa_id = me.madrasa_id
        and a.date = p_today
        and (
          (coalesce(s.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(s.section, 'banat') = 'banat' and me.banat_allowed)
        )
        and (p_section is null or coalesce(s.section, 'banat') = p_section)
    ),
    'att_teachers', (
      select jsonb_build_object(
        'present', count(*) filter (where a.status = 'present'),
        'absent', count(*) filter (where a.status = 'absent'),
        'leave', count(*) filter (where a.status = 'leave'),
        'sick', count(*) filter (where a.status = 'sick'))
      from public.teacher_attendance a
      left join public.teachers tr
        on tr.id = a.teacher_id
       and tr.madrasa_id = a.madrasa_id
      cross join me
      where a.madrasa_id = me.madrasa_id
        and a.date = p_today
        and (
          (coalesce(tr.section, 'banat') = 'banin' and me.banin_allowed)
          or (coalesce(tr.section, 'banat') = 'banat' and me.banat_allowed)
        )
        and (p_section is null or coalesce(tr.section, 'banat') = p_section)
    ),
    -- امتحانات (تازہ پہلے) + ہر امتحان کے شرکاء کی گنتی
    'exams', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', x.id, 'name', x.name,
                 'exam_date', x.exam_date,
                 'participants', x.participants)
               order by x.exam_date desc)
      from (
        select e.id, e.name, e.exam_date,
               count(distinct r.student_id) filter (
                 where r.id is not null
                   and (
                     (coalesce(s.section, 'banat') = 'banin'
                        and me.banin_allowed)
                     or (coalesce(s.section, 'banat') = 'banat'
                        and me.banat_allowed)
                   )
                   and (p_section is null
                        or coalesce(s.section, 'banat') = p_section)
               )::bigint as participants
        from public.exams e
        cross join me
        left join public.exam_results r
          on r.exam_id = e.id
         and r.madrasa_id = me.madrasa_id
        left join public.students s
          on s.id = r.student_id
         and s.madrasa_id = r.madrasa_id
        where e.madrasa_id = me.madrasa_id
          and (
            (coalesce(e.section, 'banat') = 'banin' and me.banin_allowed)
            or (coalesce(e.section, 'banat') = 'banat' and me.banat_allowed)
          )
          and (p_section is null or coalesce(e.section, 'banat') = p_section)
        group by e.id, e.name, e.exam_date, me.banin_allowed, me.banat_allowed
      ) x
    ), '[]'::jsonb),
    'notices_active', (
      select count(*)::bigint
      from public.notices n
      cross join me
      where n.madrasa_id = me.madrasa_id
        and n.status = 'active'
    ),
    'documents_total', (
      select count(*)::bigint
      from public.documents d
      cross join me
      where d.madrasa_id = me.madrasa_id
    ),
    'documents_expired', (
      select count(*)::bigint
      from public.documents d
      cross join me
      where d.madrasa_id = me.madrasa_id
        and d.status = 'active'
        and d.expiry_date < p_today
    )
  )
  from me
$$;

grant execute on function public.get_reports_summary(date, text, text)
  to authenticated;

-- ------------------------------------------------------------
-- 4) سال کی رپورٹ کی گنتیاں — اندراج جماعت/شعبہ/حصہ/حالت کے حساب سے
--    p_section دیا ہو تو صرف وہی حصہ (خالی حصہ والی قطار نہیں آئے گی،
--    جیسے صفحے پر پہلے ہوتا تھا)؛ نہ دیا ہو تو اجازت والے حصے
-- ------------------------------------------------------------
create or replace function public.get_year_report_counts(
  p_year_id uuid,
  p_section text default null
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'class_name', c.class_name, 'department', c.department,
           'section', c.section, 'status', c.status, 'count', c.n)),
         '[]'::jsonb)
  from (
    select e.class_name, e.department, e.section, e.status,
           count(*)::bigint as n
    from public.enrollments e
    where e.madrasa_id = public.my_madrasa_id()
      and e.academic_year_id = p_year_id
      and (p_section is null or e.section = p_section)
      and public.my_section_allowed(coalesce(e.section, 'banat'))
    group by e.class_name, e.department, e.section, e.status
  ) c
$$;

grant execute on function public.get_year_report_counts(uuid, text)
  to authenticated;

-- تلاش تیز ہو — مدرسہ + مہینہ/تاریخ کے حساب سے
create index if not exists fee_payments_madrasa_fee_month_idx
  on public.fee_payments (madrasa_id, fee_month)
  include (amount, status, student_id, receipt_number);
create index if not exists fee_payments_madrasa_payment_date_idx
  on public.fee_payments (madrasa_id, payment_date)
  include (amount, status, student_id, receipt_number);
create index if not exists donations_madrasa_date_idx
  on public.donations (madrasa_id, donation_date)
  include (amount, section, status, receipt_number);
create index if not exists zakat_records_madrasa_date_idx
  on public.zakat_records (madrasa_id, record_date)
  include (amount, section, status, kind, receipt_number);
create index if not exists ushr_records_madrasa_date_idx
  on public.ushr_records (madrasa_id, record_date)
  include (amount, section, status, kind, receipt_number);
create index if not exists exam_results_madrasa_exam_idx
  on public.exam_results (madrasa_id, exam_id)
  include (student_id);
create index if not exists enrollments_madrasa_year_idx
  on public.enrollments (madrasa_id, academic_year_id)
  include (class_name, department, section, status);
