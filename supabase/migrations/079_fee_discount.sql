-- فیس رعایت (15-12-2026)
-- ماہانہ رعایت روپوں میں؛ پوری فیس کے برابر ہو تو مکمل معافی۔
-- صفر یعنی کوئی رعایت نہیں (پرانے ریکارڈ ویسے ہی رہیں گے)۔
alter table public.students
  add column if not exists fee_discount numeric not null default 0;
