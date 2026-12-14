-- عطیہ دہندہ کا واٹس ایپ نمبر (14-12-2026)
-- زکوٰۃ، عشر اور عطیات کی رسید پر شکریے کا پیغام بھیجنے کے لیے۔
alter table public.zakat_records
  add column if not exists donor_phone text;
alter table public.ushr_records
  add column if not exists donor_phone text;
alter table public.donations
  add column if not exists donor_phone text;
