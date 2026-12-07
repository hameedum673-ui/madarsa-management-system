-- ============================================================
-- مرحلہ 069 — عملے کی دو شکایتیں (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 068 چل چکی ہوں، پھر یہ فائل چلائیں۔
--
-- حصہ 1 — 'library' کی جانچ:
--   لائبریری کا ماڈیول (مرحلہ 100/101) اجازتوں کی فہرست میں ہے مگر
--   user_permissions کی جانچ (migration 042) میں 'library' رہ گیا تھا۔
--   اجازتیں ایک ہی بیان میں سب ماڈیولز کی محفوظ ہوتی ہیں، اس لیے ایک
--   قطار کی جانچ ناکام ہوتے ہی ساری اجازتیں محفوظ نہیں ہوتی تھیں
--   (Postgres خرابی 23514) — مالک ساری اجازتیں دینا چاہے تو بھی نہ ملتیں۔
--   یہ وہی خرابی ہے جو عشر کے ساتھ مرحلہ 48 میں ملی تھی (042)۔
-- حصہ 2 — ٹرائل والا Gmail عملہ بن سکے:
--   نیا Gmail منظور ہوتے ہی اسے اپنا الگ مدرسہ مل جاتا ہے، اس لیے مالک
--   اسے عملہ نہیں بنا سکتا تھا ("اس Gmail کا اپنا مدرسہ پہلے سے ہے")۔
--   نیا محفوظ فنکشن transfer_gmail_to_staff:
--     - زیرِ منظوری قطار (مدرسہ ہی نہیں) → اسی کو عملہ بنا دیتا ہے؛
--     - خالی ٹرائل مدرسے کا مالک (نہ طالب علم، نہ استاد، نہ داخلہ،
--       نہ عملہ، نہ دوسرا profile) → اسے نئے مدرسے کا عملہ بنا دیتا ہے
--       اور اس کا profile بھی نئے مدرسے سے جوڑ دیتا ہے؛
--     - ڈیٹا والے مدرسے کا مالک → 'has_data' لوٹاتا ہے (منتقل نہیں ہوتا)؛
--     - کسی اور مدرسے کا عملہ → 'other_staff' لوٹاتا ہے۔
--   خالی ٹرائل مدرسے کی قطار ڈیٹا بیس میں رہتی ہے (کچھ حذف نہیں ہوتا)۔
--   فنکشن صرف اسی مالک کو چلانے دیتا ہے جس کا وہ مدرسہ ہے۔
-- دونوں حصے دوبارہ چلانے پر بھی ٹھیک (idempotent)۔
-- ============================================================

-- ---------- حصہ 1: 'library' کی جانچ ----------
alter table public.user_permissions
  drop constraint if exists user_permissions_module_check;

do $$
declare
  v_con text;
begin
  select conname into v_con
  from pg_constraint
  where conrelid = 'public.user_permissions'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) not like '%library%';
  if v_con is not null then
    execute format('alter table public.user_permissions drop constraint %I', v_con);
  end if;
end $$;

alter table public.user_permissions
  add constraint user_permissions_module_check
  check (module in (
    'students', 'admissions', 'idcards', 'teachers', 'staff',
    'classes', 'att-students', 'att-teachers', 'academic', 'library',
    'exams', 'income', 'expenses', 'monthly', 'yearly', 'zakat', 'ushr',
    'donations', 'welfare', 'student-exp', 'fin-reports',
    'general', 'notices', 'documents', 'reports',
    'backup', 'settings'
  ));

-- ---------- حصہ 2: ٹرائل والا Gmail عملہ بنانا ----------
-- پہلے پرانا فنکشن ہٹائیں — نتیجے کا نام بدلا ہے، اور CREATE OR REPLACE
-- سے نتیجے کی قسم نہیں بدلتی (خرابی 42P13)۔
drop function if exists public.transfer_gmail_to_staff(text, uuid, text, text, text, text, uuid);

-- نوٹ: نتیجے کا نام result_status رکھا گیا ہے — status نام approved_users
-- کے کالم سے ٹکراتا تھا اور فنکشن چلتے ہی خرابی 42702 دیتا تھا۔
-- UPDATE میں بھی status لکھنا مبہم ہوتا، اس لیے نام ہی بدل دیا گیا。
create or replace function public.transfer_gmail_to_staff(
  p_email text,
  p_madrasa_id uuid,
  p_designation text,
  p_role text,
  p_name text,
  p_whatsapp text,
  p_approved_by uuid
)
returns table (result_status text, staff_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.approved_users%rowtype;
  v_uid uuid;
  v_n integer;
begin
  -- صرف وہ مالک بلا سکتا ہے جس کا یہ مدرسہ ہے
  if not exists (
    select 1 from public.approved_users
    where lower(email) = lower(auth.email())
      and assigned_madrasa_id = p_madrasa_id
      and member_type = 'owner'
      and approved_users.status = 'approved'
  ) then
    return query select 'not_owner'::text, null::uuid;
    return;
  end if;

  select * into v_row
  from public.approved_users
  where email = p_email;
  if not found then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  -- پہلے سے اسی مدرسے کا عملہ
  if v_row.member_type = 'staff' and v_row.assigned_madrasa_id = p_madrasa_id then
    return query select 'already_here'::text, v_row.id;
    return;
  end if;
  -- کسی اور مدرسے کا عملہ
  if v_row.member_type = 'staff' then
    return query select 'other_staff'::text, v_row.id;
    return;
  end if;

  -- اپنا مدرسہ رکھنے والا مالک — خالی ہو تو منتقل، ڈیٹا ہو تو رکاوٹ
  if v_row.assigned_madrasa_id is not null
     and v_row.assigned_madrasa_id <> p_madrasa_id then
    select count(*) into v_n from public.students
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.teachers
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.admissions
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.approved_users
      where assigned_madrasa_id = v_row.assigned_madrasa_id
        and member_type = 'staff';
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.profiles
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 1 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
  end if;

  -- اپنانا / منتقل کرنا — قطار کو اس مدرسے کا عملہ بنا دیں
  update public.approved_users
  set status = 'approved',
      assigned_madrasa_id = p_madrasa_id,
      member_type = 'staff',
      designation = p_designation,
      assigned_role = p_role,
      name = p_name,
      whatsapp = nullif(p_whatsapp, ''),
      approved_by = p_approved_by,
      updated_at = now()
  where id = v_row.id;

  -- اس کا profile (ہو تو) نئے مدرسے سے جوڑ دیں —
  -- ورنہ وہ اگلی بار بھی پرانا خالی مدرسہ دیکھتا رہے گا
  select id into v_uid from auth.users where lower(email) = p_email;
  if v_uid is not null then
    update public.profiles
    set madrasa_id = p_madrasa_id, role = p_role
    where id = v_uid;
  end if;

  return query select 'ok'::text, v_row.id;
end;
$$;
