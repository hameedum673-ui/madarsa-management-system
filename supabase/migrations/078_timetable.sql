-- ٹائم ٹیبل (14-12-2026)
-- گھنٹے، درجے اور ہر خانے میں استاد و کتاب — سارا جدول ایک ریکارڈ میں۔
-- گرمیوں اور سردیوں کے الگ الگ ٹائم ٹیبل بن سکتے ہیں۔
create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  madrasa_id uuid not null references public.madrasas (id),
  name text not null,
  data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.timetables enable row level security;

drop policy if exists "own madrasa timetables read" on public.timetables;
create policy "own madrasa timetables read"
  on public.timetables for select
  to authenticated
  using (madrasa_id = public.my_madrasa_id());

drop policy if exists "own madrasa timetables insert" on public.timetables;
create policy "own madrasa timetables insert"
  on public.timetables for insert
  to authenticated
  with check (madrasa_id = public.my_madrasa_id());

drop policy if exists "own madrasa timetables update" on public.timetables;
create policy "own madrasa timetables update"
  on public.timetables for update
  to authenticated
  using (madrasa_id = public.my_madrasa_id())
  with check (madrasa_id = public.my_madrasa_id());

drop policy if exists "own madrasa timetables delete" on public.timetables;
create policy "own madrasa timetables delete"
  on public.timetables for delete
  to authenticated
  using (madrasa_id = public.my_madrasa_id());
