-- ============================================================
-- مرحلہ 086 — رفتار: باقی فہرستوں/خلاصوں کے مجموعے ایک سوال میں
-- (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 085 چل چکی ہوں، پھر یہ فائل چلائیں۔
-- (خاص طور پر 075 عطیہ دہندہ فون اور 079 فیس رعایت)
--
-- مسئلہ: طلبہ (سال والا فلٹر)، حاضری کی کم/غیر حاضر فہرستیں،
-- جماعت وار حاضری خلاصہ، فیس/فنڈز/زکوٰۃ/عشر/عطیات/فلاح/طلبہ
-- اخراجات کے کل، فیس شیڈول/چالان/جماعت خلاصہ، عطیہ دہندگان،
-- امتحان کی پوزیشن/نتیجہ کارڈ، داخلے کی گنتیاں اور طالب علم کا
-- تعلیمی ریکارڈ — یہ صفحے مجموعے/گنتی کے لیے ساری قطاریں سرور پر
-- منگوا کر وہاں حساب کرتے تھے۔ قطاریں بڑھتی جائیں تو Cloudflare
-- کا مفت سرور (10ms CPU) بھاری پڑ کر Error 1102 دے سکتا ہے۔
-- حل: نئے صرف پڑھنے والے فنکشن جو حساب ڈیٹا بیس کے اندر ہی کر کے
-- صرف مجموعے/گنتیاں/ایک صفحے کی قطاریں واپس کرتے ہیں — وہی طریقہ
-- جو آمدنی کے لیے 083، اخراجات کے لیے 084 اور رپورٹس کے لیے 085
-- میں تھا۔
--
-- اصول بالکل پرانے والے ہیں، کچھ نہیں بدلتا:
--   * صرف اپنے مدرسے کا ریکارڈ (my_madrasa_id)
--   * شعبے (بنین/بنات) کا فلٹر/اجازت جیسا صفحے پر پہلے تھا
--     (my_section_allowed جہاں صفحہ اجازت سے چھانٹتا تھا)
--   * صرف فعال (active) ریکارڈ مجموعوں میں — منسوخ شامل نہیں
--   * زکوٰۃ/عشر کے کل میں صرف وصولی (kind = 'received')؛
--     عطیہ دہندگان کے خلاصے میں پہلے کی طرح سارے فعال اندراج
--   * فیس/فلاح/طلبہ اخراجات کا شعبہ طالب علم کے ریکارڈ سے
--   * فیس رعایت کے بعد قابلِ ادا رقم، جماعت کی الگ رقم ہو تو وہی
--     ورنہ شعبے کی — شیڈول والا پرانا اصول
--   * پوزیشن: برابر نمبر والوں کی ایک جیسی (1، 2، 2، 4)
-- کوڈ میں پرانا رستہ حفاظتی جال کے طور پر باقی ہے — اگر یہ
-- migration نہ چلی ہو تو صفحے پرانے طریقے سے ویسے ہی چلیں گے۔
-- کوئی ڈیٹا نہیں بدلے گا، کچھ حذف نہیں ہوگا۔ دوبارہ چلانے پر بھی ٹھیک۔
-- ============================================================

-- ------------------------------------------------------------
-- 1) فہرستوں کا کل — فیس/زکوٰۃ/عشر/عطیات/فلاح/طلبہ اخراجات
--    p_kind: fees | zakat | ushr | donations | welfare | student_exp
--    p_section: شعبہ (خالی = سب، جیسا صفحہ بھیجتا ہے)
--    p_month: صرف فیس کے لیے (خالی = سارے مہینے)
--    p_class: صرف فیس کے لیے جماعت (خالی = سب)
--    p_extra: عطیات کی قسم / طلبہ اخراجات میں طالب علم کی شناخت
-- ------------------------------------------------------------
create or replace function public.get_list_total(
  p_kind text,
  p_section text default null,
  p_month text default null,
  p_class text default null,
  p_extra text default null
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select case p_kind
    when 'fees' then (
      select coalesce(sum(f.amount), 0)::bigint
      from public.fee_payments f
      left join public.students s
        on s.id = f.student_id
       and s.madrasa_id = f.madrasa_id
      where f.madrasa_id = public.my_madrasa_id()
        and f.status = 'active'
        and (p_month is null or f.fee_month = p_month)
        and (p_section is null
             or coalesce(s.section, 'banat') = p_section)
        and (p_class is null or s.class_name = p_class)
    )
    when 'zakat' then (
      select coalesce(sum(z.amount), 0)::bigint
      from public.zakat_records z
      where z.madrasa_id = public.my_madrasa_id()
        and z.status = 'active'
        and z.kind = 'received'
        and (p_section is null or z.section = p_section)
    )
    when 'ushr' then (
      select coalesce(sum(u.amount), 0)::bigint
      from public.ushr_records u
      where u.madrasa_id = public.my_madrasa_id()
        and u.status = 'active'
        and u.kind = 'received'
        and (p_section is null or u.section = p_section)
    )
    when 'donations' then (
      select coalesce(sum(d.amount), 0)::bigint
      from public.donations d
      where d.madrasa_id = public.my_madrasa_id()
        and d.status = 'active'
        and (p_extra is null or d.kind = p_extra)
        and (p_section is null or d.section = p_section)
    )
    when 'welfare' then (
      select coalesce(sum(w.amount), 0)::bigint
      from public.welfare_records w
      left join public.students s
        on s.id = w.student_id
       and s.madrasa_id = w.madrasa_id
      where w.madrasa_id = public.my_madrasa_id()
        and w.status = 'active'
        and (p_section is null or s.section = p_section)
    )
    when 'student_exp' then (
      select coalesce(sum(x.amount), 0)::bigint
      from public.student_expenses x
      left join public.students s
        on s.id = x.student_id
       and s.madrasa_id = x.madrasa_id
      where x.madrasa_id = public.my_madrasa_id()
        and x.status = 'active'
        and (p_extra is null or x.student_id::text = p_extra)
        and (p_section is null or s.section = p_section)
    )
    else 0::bigint
  end
$$;

grant execute on function public.get_list_total(
  text, text, text, text, text) to authenticated;

-- ------------------------------------------------------------
-- 2) فنڈز کا ملا ہوا صفحہ — ایک صفحے کی قطاریں + مد وار کل + گنتی
--    p_fund: all | zakat | ushr | sadaqah | other
--    جس مد کی اجازت نہیں وہ شامل نہیں (my_module_allowed)؛
--    مد چنی ہو تو باقی مدوں کا کل پہلے کی طرح صفر آئے گا۔
--    ترتیب پرانی والی: تاریخ تازہ پہلے، پھر رسید نمبر بڑا پہلے۔
-- ------------------------------------------------------------
create or replace function public.get_funds_page(
  p_fund text default 'all',
  p_section text default null,
  p_limit integer default 19,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with rows_all as (
    select z.id, z.receipt_number, 'zakat'::text as fund, z.kind,
           z.person_name as name, z.amount,
           z.record_date as date, z.payment_method, z.status, z.section
    from public.zakat_records z
    where z.madrasa_id = public.my_madrasa_id()
      and public.my_module_allowed('zakat')
      and (p_fund = 'all' or p_fund = 'zakat')
      and (p_section is null
           or coalesce(z.section, 'banat') = p_section)
    union all
    select u.id, u.receipt_number, 'ushr', u.kind,
           u.person_name, u.amount,
           u.record_date, u.payment_method, u.status, u.section
    from public.ushr_records u
    where u.madrasa_id = public.my_madrasa_id()
      and public.my_module_allowed('ushr')
      and (p_fund = 'all' or p_fund = 'ushr')
      and (p_section is null
           or coalesce(u.section, 'banat') = p_section)
    union all
    select d.id, d.receipt_number,
           case when d.kind = 'other' then 'other' else 'sadaqah' end,
           null::text,
           d.donor_name, d.amount,
           d.donation_date, d.payment_method, d.status, d.section
    from public.donations d
    where d.madrasa_id = public.my_madrasa_id()
      and public.my_module_allowed('donations')
      and (p_fund = 'all' or p_fund = 'sadaqah' or p_fund = 'other')
      and (p_fund = 'all'
           or (case when d.kind = 'other' then 'other' else 'sadaqah' end)
              = p_fund)
      and (p_section is null
           or coalesce(d.section, 'banat') = p_section)
  )
  select jsonb_build_object(
    'count', (select count(*)::bigint from rows_all),
    'total_zakat', (select coalesce(sum(amount), 0)::bigint
                    from rows_all
                    where fund = 'zakat' and status = 'active'
                      and kind = 'received'),
    'total_ushr', (select coalesce(sum(amount), 0)::bigint
                   from rows_all
                   where fund = 'ushr' and status = 'active'
                     and kind = 'received'),
    'total_sadaqah', (select coalesce(sum(amount), 0)::bigint
                      from rows_all
                      where fund = 'sadaqah' and status = 'active'),
    'total_other', (select coalesce(sum(amount), 0)::bigint
                    from rows_all
                    where fund = 'other' and status = 'active'),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'receipt_number', r.receipt_number,
               'fund', r.fund, 'kind', r.kind, 'name', r.name,
               'amount', r.amount, 'date', r.date,
               'payment_method', r.payment_method,
               'status', r.status, 'section', r.section)
             order by r.date desc, r.receipt_number desc)
      from (
        select * from rows_all
        order by date desc, receipt_number desc
        limit greatest(p_limit, 0) offset greatest(p_offset, 0)
      ) r
    ), '[]'::jsonb)
  )
$$;

grant execute on function public.get_funds_page(
  text, text, integer, integer) to authenticated;

-- ------------------------------------------------------------
-- 3) داخلے کی حالت وار گنتی (فلٹر سے آزاد، پہلے کی طرح سارا مدرسہ)
-- ------------------------------------------------------------
create or replace function public.get_admissions_counts()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'all', count(*)::bigint,
    'pending', (count(*) filter (where status = 'pending'))::bigint,
    'approved', (count(*) filter (where status = 'approved'))::bigint,
    'rejected', (count(*) filter (where status = 'rejected'))::bigint
  )
  from public.admissions
  where madrasa_id = public.my_madrasa_id()
$$;

grant execute on function public.get_admissions_counts() to authenticated;

-- ------------------------------------------------------------
-- 4) کم حاضری — مہینے کی گنتی فی شخص
--    p_kind: students | teachers | staff
--    صرف فعال اور اجازت والے شعبے کے لوگ (پہلے کی طرح)۔
--    ترتیب (کم فیصد پہلے) کوڈ میں پہلے جیسی ہی ہوتی ہے۔
-- ------------------------------------------------------------
create or replace function public.get_low_attendance(
  p_kind text,
  p_from date,
  p_to date
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case p_kind
    when 'students' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'name', s.name, 'father_name', s.father_name,
               'class_name', s.class_name,
               'guardian_phone', s.guardian_phone,
               'whatsapp_number', s.whatsapp_number,
               'present', c.present, 'absent', c.absent,
               'leave', c.leave_count, 'sick', c.sick))
      from public.students s
      join (
        select student_id,
               (count(*) filter (where status = 'present'))::bigint as present,
               (count(*) filter (where status = 'absent'))::bigint as absent,
               (count(*) filter (where status = 'leave'))::bigint as leave_count,
               (count(*) filter (where status = 'sick'))::bigint as sick
        from public.student_attendance
        where madrasa_id = public.my_madrasa_id()
          and date >= p_from and date < p_to
        group by student_id
      ) c on c.student_id = s.id
      where s.madrasa_id = public.my_madrasa_id()
        and s.status = 'active'
        and public.my_section_allowed(s.section)
    ), '[]'::jsonb)
    when 'teachers' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', tr.id, 'name', tr.name,
               'father_name', tr.father_name, 'position', tr.position,
               'present', c.present, 'absent', c.absent,
               'leave', c.leave_count, 'sick', c.sick))
      from public.teachers tr
      join (
        select teacher_id,
               (count(*) filter (where status = 'present'))::bigint as present,
               (count(*) filter (where status = 'absent'))::bigint as absent,
               (count(*) filter (where status = 'leave'))::bigint as leave_count,
               (count(*) filter (where status = 'sick'))::bigint as sick
        from public.teacher_attendance
        where madrasa_id = public.my_madrasa_id()
          and date >= p_from and date < p_to
        group by teacher_id
      ) c on c.teacher_id = tr.id
      where tr.madrasa_id = public.my_madrasa_id()
        and tr.status = 'active'
        and public.my_section_allowed(tr.section)
    ), '[]'::jsonb)
    when 'staff' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', st.id, 'name', st.name,
               'father_name', st.father_name, 'position', st.position,
               'present', c.present, 'absent', c.absent,
               'leave', c.leave_count, 'sick', c.sick))
      from public.staff st
      join (
        select staff_id,
               (count(*) filter (where status = 'present'))::bigint as present,
               (count(*) filter (where status = 'absent'))::bigint as absent,
               (count(*) filter (where status = 'leave'))::bigint as leave_count,
               (count(*) filter (where status = 'sick'))::bigint as sick
        from public.staff_attendance
        where madrasa_id = public.my_madrasa_id()
          and date >= p_from and date < p_to
        group by staff_id
      ) c on c.staff_id = st.id
      where st.madrasa_id = public.my_madrasa_id()
        and st.status = 'active'
        and public.my_section_allowed(st.section)
    ), '[]'::jsonb)
    else '[]'::jsonb
  end
$$;

grant execute on function public.get_low_attendance(text, date, date)
  to authenticated;

-- ------------------------------------------------------------
-- 5) جماعت وار آج کی حاضری خلاصہ (حاضری صفحے کے اوپر والا ڈبہ)
--    فعال طلبہ، اجازت والے شعبے — فی جماعت کل/نشان زدہ/حاضر۔
-- ------------------------------------------------------------
create or replace function public.get_class_attendance_summary(
  p_date date
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'department', g.department, 'section', g.section,
           'class_name', g.class_name, 'total', g.total,
           'marked', g.marked, 'present', g.present)), '[]'::jsonb)
  from (
    select s.department, s.section, s.class_name,
           count(*)::bigint as total,
           count(a.student_id)::bigint as marked,
           (count(*) filter (where a.status = 'present'))::bigint as present
    from public.students s
    left join public.student_attendance a
      on a.student_id = s.id
     and a.madrasa_id = s.madrasa_id
     and a.date = p_date
    where s.madrasa_id = public.my_madrasa_id()
      and s.status = 'active'
      and public.my_section_allowed(s.section)
    group by s.department, s.section, s.class_name
  ) g
$$;

grant execute on function public.get_class_attendance_summary(date)
  to authenticated;

-- ------------------------------------------------------------
-- 6) غیر حاضر/رخصت/مریض طلبہ (ایک دن) — نام اور حالت ساتھ
--    ترتیب پرانی والی: جماعت، پھر نام۔
-- ------------------------------------------------------------
create or replace function public.get_absent_students(p_date date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'father_name', s.father_name,
           'class_name', s.class_name,
           'guardian_phone', s.guardian_phone,
           'whatsapp_number', s.whatsapp_number,
           'status', a.status)
         order by s.class_name asc, s.name asc), '[]'::jsonb)
  from public.student_attendance a
  join public.students s
    on s.id = a.student_id
   and s.madrasa_id = a.madrasa_id
  where a.madrasa_id = public.my_madrasa_id()
    and a.date = p_date
    and a.status in ('absent', 'leave', 'sick')
    and public.my_section_allowed(s.section)
$$;

grant execute on function public.get_absent_students(date)
  to authenticated;

-- ------------------------------------------------------------
-- 7) مہینے کی ادا شدہ فیس فی طالب علم (شیڈول/چالان کے لیے)
-- ------------------------------------------------------------
create or replace function public.get_fee_paid_by_student(p_month text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'student_id', g.student_id, 'total', g.total)), '[]'::jsonb)
  from (
    select student_id, sum(amount)::bigint as total
    from public.fee_payments
    where madrasa_id = public.my_madrasa_id()
      and fee_month = p_month
      and status = 'active'
    group by student_id
  ) g
$$;

grant execute on function public.get_fee_paid_by_student(text)
  to authenticated;

-- ------------------------------------------------------------
-- 8) جماعت وار فیس خلاصہ — متوقع (رعایت کے بعد) اور وصول شدہ
--    مکمل معافی/فیس طے نہ ہو تو طالب علم گنتی میں نہیں (پہلے کی طرح)۔
--    باقی رقم اور ترتیب کوڈ میں پہلے جیسی ہی ہوتی ہے۔
-- ------------------------------------------------------------
create or replace function public.get_class_fee_summary(p_month text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with students_f as (
    select s.id, s.department, s.section,
           coalesce(s.class_name, '') as class_name,
           greatest(0, sched.amount
                       - greatest(0, coalesce(s.fee_discount, 0)))
             as expected
    from public.students s
    left join lateral (
      select fs.amount
      from public.fee_schedule fs
      where fs.madrasa_id = s.madrasa_id
        and fs.status = 'active'
        and fs.department = s.department
        and fs.class_name in (coalesce(s.class_name, ''), '')
      order by (fs.class_name = '') asc
      limit 1
    ) sched on true
    where s.madrasa_id = public.my_madrasa_id()
      and s.status = 'active'
      and public.my_section_allowed(coalesce(s.section, 'banat'))
  ),
  paid as (
    select student_id, sum(amount)::bigint as total
    from public.fee_payments
    where madrasa_id = public.my_madrasa_id()
      and fee_month = p_month
      and status = 'active'
    group by student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'department', g.department, 'class_name', g.class_name,
           'section', g.section, 'students', g.students,
           'expected', g.expected, 'collected', g.collected)),
         '[]'::jsonb)
  from (
    select sf.department, sf.class_name, sf.section,
           count(*)::bigint as students,
           sum(sf.expected)::bigint as expected,
           coalesce(sum(p.total), 0)::bigint as collected
    from students_f sf
    left join paid p on p.student_id = sf.id
    where sf.expected > 0
    group by sf.department, sf.class_name, sf.section
  ) g
$$;

grant execute on function public.get_class_fee_summary(text)
  to authenticated;

-- ------------------------------------------------------------
-- 9) عطیہ دہندگان کا خلاصہ — نام+فون کے حساب سے اکٹھا
--    جس مد کی اجازت نہیں وہ شامل نہیں؛ اجازت والے شعبے ہی۔
--    p_from/p_to خالی ہوں تو سارا عرصہ، ورنہ تعلیمی سال کی مدت
--    (دونوں تاریخیں شامل، پہلے کی طرح)۔ نام کی خالی جگہیں صاف
--    کر کے ملایا جاتا ہے، جیسا کوڈ میں ہوتا تھا۔
-- ------------------------------------------------------------
create or replace function public.get_donor_summary(
  p_from date default null,
  p_to date default null
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with records as (
    select 'zakat'::text as head, z.person_name as name,
           z.donor_phone as phone, z.amount
    from public.zakat_records z
    where z.madrasa_id = public.my_madrasa_id()
      and z.status = 'active'
      and public.my_module_allowed('zakat')
      and public.my_section_allowed(coalesce(z.section, 'banat'))
      and (p_from is null
           or (z.record_date >= p_from and z.record_date <= p_to))
    union all
    select 'ushr', u.person_name, u.donor_phone, u.amount
    from public.ushr_records u
    where u.madrasa_id = public.my_madrasa_id()
      and u.status = 'active'
      and public.my_module_allowed('ushr')
      and public.my_section_allowed(coalesce(u.section, 'banat'))
      and (p_from is null
           or (u.record_date >= p_from and u.record_date <= p_to))
    union all
    select 'donation', d.donor_name, d.donor_phone, d.amount
    from public.donations d
    where d.madrasa_id = public.my_madrasa_id()
      and d.status = 'active'
      and public.my_module_allowed('donations')
      and public.my_section_allowed(coalesce(d.section, 'banat'))
      and (p_from is null
           or (d.donation_date >= p_from and d.donation_date <= p_to))
  ),
  cleaned as (
    select head,
           regexp_replace(btrim(name), '\s+', ' ', 'g') as name,
           nullif(btrim(coalesce(phone, '')), '') as phone,
           amount
    from records
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', g.name, 'phone', g.phone, 'count', g.n,
           'zakat', g.zakat, 'ushr', g.ushr,
           'donation', g.donation, 'total', g.total)), '[]'::jsonb)
  from (
    select min(name) as name, phone, count(*)::bigint as n,
           (coalesce(sum(amount) filter (where head = 'zakat'), 0))::bigint
             as zakat,
           (coalesce(sum(amount) filter (where head = 'ushr'), 0))::bigint
             as ushr,
           (coalesce(sum(amount) filter (where head = 'donation'), 0))::bigint
             as donation,
           sum(amount)::bigint as total
    from cleaned
    where name <> ''
    group by lower(name), phone
  ) g
$$;

grant execute on function public.get_donor_summary(date, date)
  to authenticated;

-- ------------------------------------------------------------
-- 10) امتحان کے کل نمبر فی طالب علم (پوزیشن فہرست کے لیے)
--     وہی طلبہ جو امتحان کے شعبے/حصے/جماعت کے فعال طلبہ ہیں اور
--     جن کے نمبر درج ہیں۔ پوزیشن/درجہ کوڈ میں پہلے جیسا بنتا ہے۔
-- ------------------------------------------------------------
create or replace function public.get_exam_totals(p_exam_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'father_name', s.father_name,
           'registration_number', s.registration_number,
           'class_name', s.class_name, 'total', g.total)
         order by s.registration_number asc), '[]'::jsonb)
  from public.exams e
  join public.students s
    on s.madrasa_id = e.madrasa_id
   and s.department = e.department
   and s.status = 'active'
   and (e.section is null or s.section = e.section)
   and (e.class_name is null or s.class_name = e.class_name)
  join (
    select student_id, sum(marks_obtained)::bigint as total
    from public.exam_results
    where madrasa_id = public.my_madrasa_id()
      and exam_id = p_exam_id
    group by student_id
  ) g on g.student_id = s.id
  where e.id = p_exam_id
    and e.madrasa_id = public.my_madrasa_id()
$$;

grant execute on function public.get_exam_totals(uuid) to authenticated;

-- ------------------------------------------------------------
-- 11) ایک طالب علم کا نتیجہ کارڈ — کل، پوزیشن اور مضمون وار نمبر
--     طالب علم اس امتحان کے فعال طلبہ میں نہ ہو یا نمبر درج نہ
--     ہوں تو null (صفحہ پہلے کی طرح "نمبر درج نہیں" دکھائے گا)۔
-- ------------------------------------------------------------
create or replace function public.get_exam_student_result(
  p_exam_id uuid,
  p_student_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with cohort as (
    select s.id
    from public.exams e
    join public.students s
      on s.madrasa_id = e.madrasa_id
     and s.department = e.department
     and s.status = 'active'
     and (e.section is null or s.section = e.section)
     and (e.class_name is null or s.class_name = e.class_name)
    where e.id = p_exam_id
      and e.madrasa_id = public.my_madrasa_id()
  ),
  totals as (
    select r.student_id, sum(r.marks_obtained)::bigint as total
    from public.exam_results r
    join cohort c on c.id = r.student_id
    where r.madrasa_id = public.my_madrasa_id()
      and r.exam_id = p_exam_id
    group by r.student_id
  ),
  mine as (
    select total from totals where student_id = p_student_id
  )
  select case when exists (select 1 from mine) then
    jsonb_build_object(
      'total', (select total from mine),
      'position', (
        select (1 + count(*))::bigint
        from totals t, mine m
        where t.total > m.total
      ),
      'marks', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'subject', r.subject,
                 'marks_obtained', r.marks_obtained))
        from public.exam_results r
        where r.madrasa_id = public.my_madrasa_id()
          and r.exam_id = p_exam_id
          and r.student_id = p_student_id
      ), '[]'::jsonb)
    )
  end
$$;

grant execute on function public.get_exam_student_result(uuid, uuid)
  to authenticated;

-- ------------------------------------------------------------
-- 12) طالب علم کا تعلیمی ریکارڈ — حاضری گنتی + امتحان وار نتیجہ
--     پوزیشن پہلے کی طرح مدرسے کے سارے طلبہ (فعال/خارج شدہ سب)
--     میں سے، جن کے اس امتحان میں نمبر درج ہیں۔
-- ------------------------------------------------------------
create or replace function public.get_student_academic(
  p_student_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select public.my_madrasa_id() as madrasa_id
  ),
  totals as (
    select r.exam_id, r.student_id,
           sum(r.marks_obtained)::bigint as total
    from public.exam_results r
    join public.students s
      on s.id = r.student_id
     and s.madrasa_id = r.madrasa_id
    cross join me
    where r.madrasa_id = me.madrasa_id
    group by r.exam_id, r.student_id
  )
  select case when exists (
      select 1 from public.students s, me
      where s.id = p_student_id and s.madrasa_id = me.madrasa_id
    ) then
    jsonb_build_object(
      'attendance', (
        select jsonb_build_object(
          'present', (count(*) filter (where a.status = 'present'))::bigint,
          'absent', (count(*) filter (where a.status = 'absent'))::bigint,
          'leave', (count(*) filter (where a.status = 'leave'))::bigint,
          'sick', (count(*) filter (where a.status = 'sick'))::bigint,
          'total', count(*)::bigint)
        from public.student_attendance a, me
        where a.madrasa_id = me.madrasa_id
          and a.student_id = p_student_id
      ),
      'exams', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', e.id, 'name', e.name, 'exam_date', e.exam_date,
                 'exam_type', e.exam_type,
                 'subjects_count',
                   coalesce(cardinality(e.subjects), 0)::bigint,
                 'total', mine.total,
                 'position', (
                   select (1 + count(*))::bigint
                   from totals t
                   where t.exam_id = e.id and t.total > mine.total
                 ))
               order by e.exam_date desc)
        from public.exams e
        join totals mine
          on mine.exam_id = e.id
         and mine.student_id = p_student_id
        cross join me
        where e.madrasa_id = me.madrasa_id
      ), '[]'::jsonb)
    )
  end
  from me
$$;

grant execute on function public.get_student_academic(uuid)
  to authenticated;

-- ------------------------------------------------------------
-- 13) طلبہ فہرست — سال والا فلٹر، ایک صفحہ + کل گنتی
--     جماعت اس سال کے اندراج سے آتی ہے (year_class)، ترتیب اور
--     تلاش (نام/والد/رجسٹریشن) پہلے جیسی۔ p_allowed_section:
--     اجازت والا ایک ہی حصہ ہو تو وہی، کوئی نہ ہو تو '__none__'،
--     دونوں ہوں تو خالی۔
-- ------------------------------------------------------------
create or replace function public.get_students_year_page(
  p_year_id uuid,
  p_section text default null,
  p_department text default null,
  p_class text default null,
  p_allowed_section text default null,
  p_search text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with rows_all as (
    select s.id, s.registration_number, s.name, s.father_name,
           s.department, s.section, s.class_name, s.admission_type,
           s.admission_date, s.status, s.photo_path, s.created_at,
           e.class_name as year_class
    from public.enrollments e
    join public.students s
      on s.id = e.student_id
     and s.madrasa_id = e.madrasa_id
    where e.madrasa_id = public.my_madrasa_id()
      and e.academic_year_id = p_year_id
      and (p_section is null or e.section = p_section)
      and (p_department is null or e.department = p_department)
      and (p_class is null or e.class_name = p_class)
      and (p_allowed_section is null
           or e.section = p_allowed_section)
      and (p_search is null or p_search = ''
           or s.name ilike '%' || p_search || '%'
           or s.father_name ilike '%' || p_search || '%'
           or s.registration_number ilike '%' || p_search || '%')
  )
  select jsonb_build_object(
    'count', (select count(*)::bigint from rows_all),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id,
               'registration_number', r.registration_number,
               'name', r.name, 'father_name', r.father_name,
               'department', r.department, 'section', r.section,
               'class_name', r.class_name,
               'admission_type', r.admission_type,
               'admission_date', r.admission_date,
               'status', r.status, 'photo_path', r.photo_path,
               'year_class', r.year_class)
             order by r.created_at desc)
      from (
        select * from rows_all
        order by created_at desc
        limit greatest(p_limit, 0) offset greatest(p_offset, 0)
      ) r
    ), '[]'::jsonb)
  )
$$;

grant execute on function public.get_students_year_page(
  uuid, text, text, text, text, text, integer, integer)
  to authenticated;

-- تلاش تیز ہو — مدرسہ + تاریخ/حالت کے حساب سے
create index if not exists student_attendance_madrasa_date_idx
  on public.student_attendance (madrasa_id, date)
  include (student_id, status);
create index if not exists teacher_attendance_madrasa_date_idx
  on public.teacher_attendance (madrasa_id, date)
  include (teacher_id, status);
create index if not exists staff_attendance_madrasa_date_idx
  on public.staff_attendance (madrasa_id, date)
  include (staff_id, status);
create index if not exists welfare_records_madrasa_status_idx
  on public.welfare_records (madrasa_id, status)
  include (amount, student_id);
create index if not exists student_expenses_madrasa_status_idx
  on public.student_expenses (madrasa_id, status)
  include (amount, student_id);
create index if not exists admissions_madrasa_status_idx
  on public.admissions (madrasa_id, status);
