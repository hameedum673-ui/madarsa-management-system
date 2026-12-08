-- ============================================================
-- مرمت 071 — مالک کا کھاتہ واپس اس کے اصل مدرسے سے جوڑنا
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 070 چل چکی ہو، پھر یہ فائل چلائیں۔
--
-- پس منظر (مرحلہ 070 کی خرابی): مالک نے ناظم تعلیمات کو عملہ بنایا تو
-- اس کا کھاتہ مالک کے مدرسے سے جڑ گیا — مدرسے میں 2 profile ہو گئے۔
-- پرانا ensure_my_workspace سمجھا کہ مدرسہ دو مالکوں میں بٹا ہے اور
-- مالک کے لیے نیا خالی مدرسہ بنا کر مالک کا کھاتہ وہاں منتقل کر دیا۔
-- مالک کو اپنا نام/آمدنی/اخراجات غائب لگتے تھے — ڈیٹا پرانے مدرسے میں
-- اپنی جگہ موجود تھا، کچھ مٹا نہیں۔ عملہ پرانے مدرسے میں ہی رہا۔
--
-- یہ فائل کسی کا Gmail نہیں مانگتی — وہ آڈٹ لاگ میں موجود تازہ ترین
-- 'workspace_created' والی لائن سے خود ڈھونڈتی ہے کہ کس مالک کو الگ
-- کیا گیا تھا، اور صرف اسی صورت میں مرمت کرتی ہے جب سب شرطیں پوری ہوں:
--   1) وہ مالک اب بھی نئے (خالی) مدرسے سے جڑا ہوا ہے؛
--   2) پرانے مدرسے میں عملہ کا ریکارڈ ہے (یعنی الگ ہونا عملہ جڑنے کی
--      وجہ سے ہوا تھا، دو مالکوں کی وجہ سے نہیں)؛
--   3) نیا مدرسہ بالکل خالی ہے (نہ طالب علم، نہ استاد، نہ فیس، نہ خرچ)؛
--   4) یہ واقعہ 01-12-2026 یا اس کے بعد کا ہے۔
-- شرط پوری نہ ہو تو فائل کچھ نہیں بدلتی — خرابی کا پیغام دکھا کر رک
-- جاتی ہے۔ کچھ حذف نہیں ہوتا: نیا خالی مدرسہ اپنی جگہ رہتا ہے (آڈٹ
-- لاگ اس سے جڑا ہے)، صرف مالک کا کھاتہ واپس پرانے مدرسے سے جوڑ دیا
-- جاتا ہے۔ عملہ جوں کا توں رہتا ہے — اس کی اجازتیں نہیں بدلتیں۔
-- دوبارہ چلانے پر بھی ٹھیک — جس کی مرمت ہو چکی اسے دوبارہ نہیں چھیڑا
-- جاتا (اگلی بار اگلا متاثرہ مالک ملے تو اس کی مرمت ہو جائے گی)۔
-- ============================================================

do $$
declare
  v_user_id uuid;
  v_email text;
  v_old uuid;
  v_new uuid;
  v_staff integer;
  v_n integer;
begin
  -- تازہ ترین 'workspace_created' والی لائن جس کا مالک اب بھی نئے مدرسے پر ہے
  select a.user_id, (a.details ->> 'old_madrasa_id')::uuid, a.madrasa_id
  into v_user_id, v_old, v_new
  from public.audit_log a
  join public.approved_users au
    on lower(au.email) = lower((select email from auth.users where id = a.user_id))
  where a.action = 'workspace_created'
    and a.created_at >= '2026-12-01'
    and au.assigned_madrasa_id = a.madrasa_id
    and (a.details ->> 'old_madrasa_id') is not null
  order by a.created_at desc
  limit 1;

  if v_user_id is null then
    raise exception 'کوئی مرمت نہیں ہوئی — آڈٹ لاگ میں کوئی ایسا مالک نہیں ملا جو نئے خالی مدرسے پر ہو۔ مجھے بتائیں۔';
  end if;

  select email into v_email from auth.users where id = v_user_id;

  -- پرانا مدرسہ موجود ہے؟
  if not exists (select 1 from public.madrasas where id = v_old) then
    raise exception 'پرانا مدرسہ نہیں ملا — مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;

  -- پرانے مدرسے میں عملہ ہے؟ (یعنی الگ ہونا عملہ جڑنے کی وجہ سے ہوا تھا)
  select count(*) into v_staff from public.approved_users
  where assigned_madrasa_id = v_old and member_type = 'staff';
  if v_staff = 0 then
    raise exception 'پرانے مدرسے میں عملہ نہیں ملا — یہ دو مالکوں والا معاملہ لگتا ہے، مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;

  -- نیا مدرسہ بالکل خالی ہے؟
  select count(*) into v_n from public.students where madrasa_id = v_new;
  if v_n > 0 then
    raise exception 'نیا مدرسہ خالی نہیں — اس میں طلبہ ہیں، مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;
  select count(*) into v_n from public.teachers where madrasa_id = v_new;
  if v_n > 0 then
    raise exception 'نیا مدرسہ خالی نہیں — اس میں اساتذہ ہیں، مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;
  select count(*) into v_n from public.fee_payments where madrasa_id = v_new;
  if v_n > 0 then
    raise exception 'نیا مدرسہ خالی نہیں — اس میں فیس ہے، مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;
  select count(*) into v_n from public.expenses where madrasa_id = v_new;
  if v_n > 0 then
    raise exception 'نیا مدرسہ خالی نہیں — اس میں اخراجات ہیں، مرمت نہیں ہوئی۔ مجھے بتائیں۔';
  end if;

  -- مرمت — مالک کا کھاتہ واپس پرانے مدرسے سے جوڑ دیں
  update public.profiles
  set madrasa_id = v_old
  where id = v_user_id;

  update public.approved_users
  set assigned_madrasa_id = v_old,
      updated_at = now()
  where lower(email) = lower(v_email);

  raise notice 'مرمت ہو گئی: % اب واپس اپنے اصل مدرسے سے جڑا ہے۔', v_email;
end $$;

-- نتیجہ دیکھیں: جس کی مرمت ہوئی اس کا کھاتہ اب کس مدرسے سے جڑا ہے
-- (طلبہ کی تعداد اصل مدرسے کی ہے — صفر نہیں ہونی چاہیے)
select au.email,
       au.member_type,
       au.status,
       au.assigned_madrasa_id,
       (select count(*) from public.students s
        where s.madrasa_id = au.assigned_madrasa_id) as students_in_madrasa
from public.approved_users au
where au.member_type = 'owner'
  and au.assigned_madrasa_id in (
    select (a.details ->> 'old_madrasa_id')::uuid
    from public.audit_log a
    where a.action = 'workspace_created'
      and a.created_at >= '2026-12-01'
  );
