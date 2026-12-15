-- ============================================================
-- مرحلہ 081 — عملے کی حاضری (att-staff) کی اجازت
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 001 تا 080 چل چکی ہوں، پھر یہ فائل چلائیں۔
--
-- مسئلہ: عملے کی حاضری کا ماڈیول اجازتوں کی فہرست میں نہیں تھا،
-- اس لیے ہر عملہ عملے کی حاضری لگا سکتا تھا — مالک اسے بند ہی
-- نہیں کر سکتا تھا۔ اب 'att-staff' اجازتوں میں شامل ہے۔
--
-- حصہ 1 — user_permissions کی جانچ میں 'att-staff' شامل کرنا
--   (وہی طریقہ جو عشر کے لیے 042 اور لائبریری کے لیے 069 میں تھا)۔
-- حصہ 2 — my_module_allowed() کی درستگی: att-staff کی اپنی قطار
--   نہ ہو (پرانا عملہ) تو اساتذہ کی حاضری (att-teachers) والی
--   اجازت چلے گی — تاکہ کسی کی رسائی اچانک نہ بڑھے نہ گھٹے۔
--   مالک اگلی بار اجازتیں محفوظ کرے تو att-staff کی اپنی قطار
--   بن جائے گی اور پھر وہی چلے گی۔
--
-- نوٹ: یہ SQL چلنے سے پہلے بھی کوڈ ٹوٹتا نہیں — اجازتیں محفوظ
-- کرتے وقت att-staff کے بغیر دوبارہ کوشش ہو جاتی ہے، اور
-- att-staff کی جانچ att-teachers سے ہوتی ہے۔ مگر att-staff کو
-- الگ سے بند/کھولنا اسی SQL کے بعد ممکن ہوگا۔
-- دونوں حصے دوبارہ چلانے پر بھی ٹھیک (idempotent)۔
-- ============================================================

-- ---------- حصہ 1: 'att-staff' کی جانچ ----------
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
    and pg_get_constraintdef(oid) not like '%att-staff%';
  if v_con is not null then
    execute format('alter table public.user_permissions drop constraint %I', v_con);
  end if;
end $$;

alter table public.user_permissions
  add constraint user_permissions_module_check
  check (module in (
    'students', 'admissions', 'idcards', 'teachers', 'staff',
    'classes', 'att-students', 'att-teachers', 'att-staff',
    'academic', 'library',
    'exams', 'income', 'expenses', 'monthly', 'yearly', 'zakat', 'ushr',
    'donations', 'welfare', 'student-exp', 'fin-reports',
    'general', 'notices', 'documents', 'reports',
    'backup', 'settings'
  ));

-- ---------- حصہ 2: att-staff کی جانچ میں att-teachers کا سہارا ----------
create or replace function public.my_module_allowed(p_module text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_app_admin() then true
    when exists (
      select 1 from public.user_permissions
      where user_email = auth.email()
        and module = p_module
        and allowed = false
    ) then false
    -- att-staff کی اپنی قطار نہ ہو تو att-teachers بند ہونے پر یہ بھی بند
    when p_module = 'att-staff'
      and not exists (
        select 1 from public.user_permissions
        where user_email = auth.email()
          and module = 'att-staff'
      )
      and exists (
        select 1 from public.user_permissions
        where user_email = auth.email()
          and module = 'att-teachers'
          and allowed = false
      ) then false
    else true
  end
$$;
