-- مرحلہ 74 — مہتمم کے دستخط اور مدرسے کی مہر (13-12-2026)
-- عمومی ریکارڈ میں دستخط اور مہر کی تصویر کا پتہ محفوظ ہوتا ہے۔
-- دوبارہ چلانے پر بھی محفوظ ہے (if not exists)۔

alter table public.madrasa_profile
  add column if not exists signature_url text;

alter table public.madrasa_profile
  add column if not exists stamp_url text;
