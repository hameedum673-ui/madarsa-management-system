-- عملے کی تصویر (14-12-2026)
-- تصویر اساتذہ والے نجی خانے (teacher-photos) میں ہی رہتی ہے۔
alter table public.staff
  add column if not exists photo_path text;
