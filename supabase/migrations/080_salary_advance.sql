-- ============================================================
-- مرحلہ 80 — تنخواہ پیشگی (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- پیشگی تنخواہ کی طرح خفیہ ہے — صرف مدرسے کا مالک دیکھے گا۔
-- پیشگی دیتے ہی اخراجات میں واؤچر (V-…) بنتا ہے؛ تنخواہ دیتے
-- وقت کٹوتی ہو تو تنخواہ کا واؤچر صرف باقی رقم کا بنتا ہے،
-- اس لیے دوہرا حساب نہیں ہوتا۔
-- ============================================================

create table if not exists public.salary_advances (
  id uuid primary key default gen_random_uuid(),
  madrasa_id uuid not null references public.madrasas (id),
  person_type text not null check (person_type in ('teacher', 'staff')),
  person_id uuid not null,
  amount integer not null check (amount > 0),
  deducted_amount integer not null default 0
    check (deducted_amount >= 0 and deducted_amount <= amount),
  advance_date date not null default current_date,
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'bank', 'jazzcash', 'easypaisa')),
  note text,
  expense_id uuid references public.expenses (id),
  status text not null default 'active' check (status in ('active', 'voided')),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists salary_advances_person_idx
  on public.salary_advances (madrasa_id, person_type, person_id, status, advance_date);

alter table public.salary_advances enable row level security;

drop policy if exists "own madrasa salary advances read" on public.salary_advances;
create policy "own madrasa salary advances read"
  on public.salary_advances for select
  to authenticated
  using (madrasa_id = public.my_madrasa_id());

drop policy if exists "own madrasa salary advances insert" on public.salary_advances;
create policy "own madrasa salary advances insert"
  on public.salary_advances for insert
  to authenticated
  with check (madrasa_id = public.my_madrasa_id());

drop policy if exists "own madrasa salary advances update" on public.salary_advances;
create policy "own madrasa salary advances update"
  on public.salary_advances for update
  to authenticated
  using (madrasa_id = public.my_madrasa_id())
  with check (madrasa_id = public.my_madrasa_id());

-- نوٹ: DELETE کی کوئی پالیسی نہیں — غلط پیشگی حذف نہیں ہوتی، منسوخ ہوتی ہے۔

-- تنخواہ کی ادائیگی میں پیشگی کٹوتی اور اس کی تقسیم (منسوخی پر بحالی کے لیے)
alter table public.salary_payments
  add column if not exists advance_deduction integer not null default 0
  check (advance_deduction >= 0);
alter table public.salary_payments
  add column if not exists advance_allocations jsonb not null default '[]'::jsonb;
