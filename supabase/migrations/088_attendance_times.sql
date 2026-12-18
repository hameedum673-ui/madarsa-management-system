-- ============================================================
-- اساتذہ و عملے کی حاضری میں وقتِ آمد اور وقتِ روانگی
-- (Supabase / PostgreSQL)
-- چلانے کی جگہ: Supabase Dashboard → SQL Editor → New query
--
-- دونوں کھیت اختیاری ہیں — خالی رہیں تو بھی حاضری ویسے ہی لگتی ہے۔
-- پرانا ریکارڈ نہیں بدلتا؛ دوبارہ چلانا بھی محفوظ ہے۔
-- ============================================================

alter table public.teacher_attendance
  add column if not exists check_in time,
  add column if not exists check_out time;

alter table public.staff_attendance
  add column if not exists check_in time,
  add column if not exists check_out time;
