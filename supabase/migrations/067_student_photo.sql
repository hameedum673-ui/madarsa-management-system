-- ============================================================
-- طالب علم کی تصویر (اختیاری — بنین / بنات دونوں کے لیے)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
-- ترتیب: پہلے migration 066 چل چکی ہو، پھر یہ فائل چلائیں۔
-- تصویر اختیاری ہے — پرانے ریکارڈ پر کوئی اثر نہیں (نیا خانہ
-- خالی ہو سکتا ہے، نئی بکٹ خالی ہے)۔ تصویر صرف وہی دیکھے گا
-- جس کی اجازت ہو — بکٹ نجی ہے، لنک دستخط شدہ (1 گھنٹہ) ملتا ہے۔
-- ============================================================

-- 1) تصویر کا راستہ — طلبہ اور داخلوں کی میز میں (خالی ہو سکتا ہے)
alter table public.students
  add column if not exists photo_path text;
alter table public.admissions
  add column if not exists photo_path text;

-- 2) تصویر رکھنے کی نجی بکٹ (public نہیں — لنک صرف لاگ اِن صارف کو ملے گا)
insert into storage.buckets (id, name, public)
values ('student-photos', 'student-photos', false)
on conflict (id) do nothing;

-- 3) Storage کی پالیسیاں — فائل کا راستہ اپنے مدرسے کی id سے شروع ہوتا ہے
--    (<madrasa_id>/<فائل>)، اس لیے دوسرے مدرسے کی فائل نہیں کھل سکتی
drop policy if exists "own madrasa student photos read" on storage.objects;
create policy "own madrasa student photos read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.my_madrasa_id()::text
  );

drop policy if exists "own madrasa student photos insert" on storage.objects;
create policy "own madrasa student photos insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.my_madrasa_id()::text
  );

drop policy if exists "own madrasa student photos update" on storage.objects;
create policy "own madrasa student photos update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.my_madrasa_id()::text
  )
  with check (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.my_madrasa_id()::text
  );

drop policy if exists "own madrasa student photos delete" on storage.objects;
create policy "own madrasa student photos delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.my_madrasa_id()::text
  );
