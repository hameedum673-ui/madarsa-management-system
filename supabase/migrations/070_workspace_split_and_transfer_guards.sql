-- ============================================================
-- مرحلہ 070 — مالک کا مدرسہ عملہ جڑنے پر خالی نہ ہو + منتقلی کی جانچ پوری
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 069 چل چکی ہوں، پھر یہ فائل چلائیں۔
--
-- حصہ 1 — ensure_my_workspace کی درستی (اصل خرابی):
--   مسئلہ: مالک نے ناظم تعلیمات کو عملہ بنایا تو اس کا کھاتہ مالک کے
--   مدرسے سے جڑ گیا — مدرسے میں 2 profile ہو گئے۔ پرانا فنکشن یہ دیکھ
--   کر سمجھتا تھا کہ مدرسہ دو مالکوں میں بٹا ہوا ہے، اس لیے مالک کے
--   لیے نیا خالی مدرسہ بنا کر مالک کا کھاتہ وہاں منتقل کر دیتا تھا۔
--   مالک کو اپنا نام/آمدنی/اخراجات غائب لگتے تھے (ڈیٹا پرانے مدرسے میں
--   موجود رہتا تھا)، اور عملہ پرانے مدرسے میں رہتا تھا اس لیے اسے نام
--   اور لوگو نظر آتے تھے۔ درستی: اب صرف مالک گنے جاتے ہیں
--   (approved_users میں member_type='owner') — عملہ جڑنے پر کچھ نہیں
--   ہوتا؛ دو مالک بٹے ہوں تو ہی الگ کیا جاتا ہے (مرحلہ 25 کی اصل حفاظت
--   برقرار)۔ ایڈمن اور عملہ پہلے کی طرح کبھی نہیں بدلے جاتے۔
-- حصہ 2 — transfer_gmail_to_staff کی دو خامیاں:
--   (الف) اپنا Gmail عملہ نہیں بن سکتا — نیا نتیجہ 'self' (پہلے مالک
--         اپنا ہی Gmail ڈال کر خود مالک سے عملہ بن جاتا تھا)؛
--   (ب) خالی کی جانچ میں پیسے کے ریکارڈ (فیس، اخراجات، عطیات، زکوٰۃ،
--       عشر) اور جماعتیں/امتحانات/اطلاعات/دستاویزات بھی گنے جائیں —
--       جس مدرسے میں کوئی بھی ریکارڈ ہو اس کا مالک منتقل نہیں ہوتا۔
-- دونوں حصے دوبارہ چلانے پر بھی ٹھیک (idempotent) — نتیجے کی قسم نہیں
-- بدلی، اس لیے CREATE OR REPLACE کافی ہے۔
-- ============================================================

-- ---------- حصہ 1: ensure_my_workspace ----------
create or replace function public.ensure_my_workspace()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_madrasa_id uuid;
  v_profile_count integer;
  v_name text;
  v_new_madrasa_id uuid;
  v_member_type text;
begin
  if auth.uid() is null then
    return false;
  end if;

  -- ایڈمن کو کبھی نہیں بدلا جاتا
  if public.is_app_admin() then
    return false;
  end if;

  -- عملہ (staff) مالک کے مدرسے میں ہی رہتا ہے — اسے کبھی الگ نہیں کیا جاتا
  select member_type into v_member_type
  from public.approved_users
  where email = auth.email();
  if v_member_type = 'staff' then
    return false;
  end if;

  -- میرا profile اور مدرسہ نکالیں
  select madrasa_id into v_madrasa_id
  from public.profiles
  where id = auth.uid();
  if v_madrasa_id is null then
    return false;
  end if;

  -- اس مدرسے سے کتنے مالک جڑے ہیں؟ صرف مالک گنے جاتے ہیں — عملہ جڑنے
  -- پر مدرسہ بٹا ہوا نہیں سمجھا جاتا (مرحلہ 070)۔ ایک ہی مالک ہو تو جگہ
  -- پہلے سے الگ ہے۔
  select count(*) into v_profile_count
  from public.approved_users
  where assigned_madrasa_id = v_madrasa_id
    and member_type = 'owner';
  if v_profile_count <= 1 then
    return false;
  end if;

  -- نیا الگ مدرسہ — نام صارف کے نام سے (نہ ہو تو ای میل کے پہلے حصے سے)
  select coalesce(
    nullif(name, ''),
    split_part(auth.email(), '@', 1)
  ) into v_name
  from public.approved_users
  where email = auth.email();
  if v_name is null or v_name = '' then
    v_name := split_part(auth.email(), '@', 1);
  end if;

  insert into public.madrasas (name)
  values (v_name || ' کا مدرسہ')
  returning id into v_new_madrasa_id;

  -- میرا profile اور منظوری کا ریکارڈ نئے مدرسے سے جوڑ دیں
  update public.profiles
  set madrasa_id = v_new_madrasa_id
  where id = auth.uid();

  update public.approved_users
  set assigned_madrasa_id = v_new_madrasa_id,
      updated_at = now()
  where email = auth.email();

  -- آڈٹ لاگ (SECURITY DEFINER ہے، اس لیے RLS اس پر لاگو نہیں ہوتی)
  insert into public.audit_log (madrasa_id, user_id, action, details)
  values (
    v_new_madrasa_id,
    auth.uid(),
    'workspace_created',
    jsonb_build_object('old_madrasa_id', v_madrasa_id::text)
  );

  return true;
exception when others then
  return false;
end;
$$;

-- ---------- حصہ 2: transfer_gmail_to_staff ----------
-- نوٹ: نتیجے کا نام result_status رکھا گیا ہے — status نام approved_users
-- کے کالم سے ٹکراتا تھا اور فنکشن چلتے ہی خرابی 42702 دیتا تھا (مرحلہ 069)۔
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

  -- اپنا Gmail عملہ نہیں بن سکتا (مرحلہ 070)
  if lower(p_email) = lower(auth.email()) then
    return query select 'self'::text, null::uuid;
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
  -- (مرحلہ 070: پیسے کے ریکارڈ، جماعتیں، امتحانات، اطلاعات اور دستاویزات
  -- بھی گنے جاتے ہیں — صرف طلبہ/اساتذہ/داخلے نہیں)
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
    select count(*) into v_n from public.fee_payments
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.expenses
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.donations
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.zakat_records
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.ushr_records
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.classes
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.exams
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.notices
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
      return query select 'has_data'::text, v_row.id;
      return;
    end if;
    select count(*) into v_n from public.documents
      where madrasa_id = v_row.assigned_madrasa_id;
    if v_n > 0 then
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
